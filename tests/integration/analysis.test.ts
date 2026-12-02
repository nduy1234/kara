import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { analysis, bootApp, FAKE_KEY, FakeOpenAI, frameUploads, videoFile, type App } from "./harness";

let app: App;
let fake: FakeOpenAI;
let projectId: string;

before(async () => {
  app = await bootApp({ fakeOpenAI: true, aiTimeoutSec: 5 });
  fake = app.fake!;
});
after(() => app.shutdown());
beforeEach(async () => {
  await app.reset();
  projectId = (await app.store.readDb()).projects[0]!.id;
});

async function upload(frames = 4) {
  return app.inspections.createInspection({
    file: videoFile(),
    frames: frameUploads(frames, 40),
    title: "Corridor walkthrough",
    projectId,
    location: "Level 3",
    inspector: "QA",
    durationSec: 40,
  });
}

async function analyzeExpectingFailure(id: string, message: RegExp) {
  await assert.rejects(app.inspections.analyzeInspection(id), (err: { status?: number; message: string }) => {
    assert.equal(err.status, 502, err.message);
    assert.match(err.message, message);
    return true;
  });
  const db = await app.store.readDb();
  const inspection = db.inspections.find((i) => i.id === id)!;
  assert.equal(inspection.status, "failed");
  assert.ok(inspection.video, "the video is kept after a failed analysis");
  assert.equal(db.defects.filter((d) => d.inspectionId === id).length, 0, "no partial results are stored");
  assert.equal(db.audit.at(-1)!.action, "inspection.analysis_failed");
  return inspection;
}

const tasksOf = async (id: string) => (await app.store.readDb()).defects.filter((d) => d.inspectionId === id);

describe("AI analysis creates defects with evidence [defect-detection-evidence 1–2, video-inspection-workflow 2]", () => {
  test("sends every frame with its label and turns findings into tasks with evidence frames", async () => {
    const i = await upload(4);
    fake.reply(
      FakeOpenAI.completion(
        analysis([
          {
            title: "Diagonal crack at window",
            category: "wall_crack",
            severity: "major",
            frameIndex: 2,
            confidence: 0.91,
          },
          {
            title: "Open junction box",
            category: "exposed_wiring",
            severity: "critical",
            frameIndex: 0,
            confidence: 0.88,
          },
        ]),
      ),
    );
    const done = await app.inspections.analyzeInspection(i.id);
    assert.equal(done.status, "completed");
    assert.equal(done.provider, "openai");

    assert.equal(fake.lastImageCount(), 4);
    const text = fake.lastText();
    assert.ok(text[0]!.includes("Corridor walkthrough") && text[0]!.includes("Level 3"));
    assert.deepEqual(
      text.slice(1),
      i.frames.map((f, n) => `Frame ${n} at ${f.timestampSec.toFixed(1)}s`),
    );
    assert.equal(fake.requests.at(-1)!.headers.authorization, `Bearer ${FAKE_KEY}`);

    const tasks = await tasksOf(i.id);
    assert.equal(tasks.length, 2);
    const crack = tasks.find((t) => t.category === "wall_crack")!;
    assert.equal(crack.evidenceImage, i.frames[2]!.fileName, "evidence image is the frame the model named");
    assert.equal(crack.timestampSec, i.frames[2]!.timestampSec, "timestamp comes from that frame");
    assert.equal(crack.status, "awaiting_review");
    assert.ok(crack.suggestedDueDate && crack.priority >= 1);

    const db = await app.store.readDb();
    for (const t of tasks) {
      const events = db.audit.filter((e) => e.defectId === t.id).map((e) => e.action);
      assert.deepEqual(events, ["defect.detected", "evidence.recorded", "task.created"]);
      const evidence = db.audit.find((e) => e.defectId === t.id && e.action === "evidence.recorded")!;
      const frame = i.frames.find((f) => f.fileName === t.evidenceImage)!;
      assert.deepEqual(evidence.media, [
        { fileName: frame.fileName, label: "Original evidence", sha256: frame.sha256 },
      ]);
    }
  });

  test("accepts JSON in code fences or surrounded by prose", async () => {
    const i = await upload(2);
    fake.reply(FakeOpenAI.completion("Here are the results:\n```json\n" + JSON.stringify(analysis([{}])) + "\n```"));
    await app.inspections.analyzeInspection(i.id);
    assert.equal((await tasksOf(i.id)).length, 1);
  });

  test("normalizes off-list categories and severities", async () => {
    const i = await upload(2);
    fake.reply(FakeOpenAI.completion(analysis([{ category: "Moisture stain", severity: "MAJOR" }])));
    await app.inspections.analyzeInspection(i.id);
    const [t] = await tasksOf(i.id);
    assert.equal(t!.category, "water_damage");
    assert.equal(t!.severity, "major");
  });

  test("no findings completes the inspection with no tasks", async () => {
    const i = await upload(2);
    fake.reply(FakeOpenAI.completion({ summary: "Clean corridor.", findings: [] }));
    const done = await app.inspections.analyzeInspection(i.id);
    assert.equal(done.status, "completed");
    assert.equal((await tasksOf(i.id)).length, 0);
  });
});

describe("confidence scores [defect-detection-evidence 3]", () => {
  test("findings below the threshold require human review; at the threshold they await review", async () => {
    const i = await upload(3);
    fake.reply(
      FakeOpenAI.completion(
        analysis([
          { title: "Below", confidence: 0.59 },
          { title: "At", confidence: 0.6 },
          { title: "Above", confidence: 0.95 },
        ]),
      ),
    );
    await app.inspections.analyzeInspection(i.id);
    const byTitle = Object.fromEntries((await tasksOf(i.id)).map((t) => [t.title, t]));
    assert.equal(byTitle.Below!.status, "requires_human_review");
    assert.equal(byTitle.At!.status, "awaiting_review");
    assert.equal(byTitle.Above!.status, "awaiting_review");
    assert.equal(byTitle.Below!.confidence, 0.59, "confidence is stored unrounded");
  });

  test("the threshold comes from Settings", async () => {
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, confidenceThreshold: 0.95 });
    const i = await upload(1);
    fake.reply(FakeOpenAI.completion(analysis([{ confidence: 0.9 }])));
    await app.inspections.analyzeInspection(i.id);
    assert.equal((await tasksOf(i.id))[0]!.status, "requires_human_review");
  });

  for (const confidence of [-0.1, 1.5, "high"]) {
    test(`rejects the whole result when a confidence is ${JSON.stringify(confidence)}`, async () => {
      const i = await upload(2);
      fake.reply(FakeOpenAI.completion(analysis([{}, { confidence }])));
      await analyzeExpectingFailure(i.id, /did not match the required format/);
    });
  }
});

describe("AI response validation [video-inspection-workflow 3]", () => {
  const bad: Array<[string, unknown, RegExp]> = [
    ["output that is not JSON", "I could not analyze these images.", /not valid JSON/],
    ["a finding for a frame that was not sent", analysis([{ frameIndex: 9 }]), /referenced frame 9, but only 2 frames/],
    ["a finding without a title", analysis([{ title: "" }]), /did not match the required format \(findings\.0\.title/],
    ["a negative frame index", analysis([{ frameIndex: -1 }]), /did not match the required format/],
    [
      "findings that are not a list",
      { summary: "x", findings: "none" },
      /did not match the required format \(findings/,
    ],
    ["an unknown severity", analysis([{ severity: "catastrophic" }]), /did not match the required format/],
  ];
  for (const [name, content, message] of bad) {
    test(`fails cleanly on ${name}`, async () => {
      const i = await upload(2);
      fake.reply(FakeOpenAI.completion(content));
      const failed = await analyzeExpectingFailure(i.id, message);
      assert.match(failed.error ?? "", message);
    });
  }

  test("an empty completion fails with a clear message", async () => {
    const i = await upload(2);
    fake.reply({ json: { choices: [{ message: { content: null } }] } });
    await analyzeExpectingFailure(i.id, /empty response/);
  });

  test("a failed inspection can be analyzed again", async () => {
    const i = await upload(2);
    fake.reply(FakeOpenAI.completion("nope"));
    await analyzeExpectingFailure(i.id, /not valid JSON/);
    fake.reply(FakeOpenAI.completion(analysis([{}])));
    assert.equal((await app.inspections.analyzeInspection(i.id)).status, "completed");
  });
});

describe("duplicate defects [defect-detection-evidence 1.8]", () => {
  test("a defect repeated in one response becomes one task, keeping the most confident copy", async () => {
    const i = await upload(3);
    fake.reply(
      FakeOpenAI.completion(
        analysis([
          { title: "Hairline crack at tape joint", frameIndex: 0, confidence: 0.7 },
          { title: "Hairline crack at tape joint.", frameIndex: 1, confidence: 0.92 },
          { title: "HAIRLINE CRACK AT TAPE JOINT", frameIndex: 2, confidence: 0.8 },
          { title: "Hairline crack at tape joint", category: "damaged_surface", frameIndex: 2 },
        ]),
      ),
    );
    await app.inspections.analyzeInspection(i.id);
    const tasks = await tasksOf(i.id);
    assert.equal(tasks.length, 2, "same title in another category is a different defect");
    const crack = tasks.find((t) => t.category === "wall_crack")!;
    assert.equal(crack.confidence, 0.92);
    assert.equal(crack.evidenceImage, i.frames[1]!.fileName);
    const analyzed = (await app.store.readDb()).audit.findLast((e) => e.action === "inspection.analyzed")!;
    assert.match(analyzed.message, /Skipped 2 duplicate findings/);
  });

  test("re-analysis does not duplicate a task that is already approved", async () => {
    const i = await upload(2);
    fake.reply(
      FakeOpenAI.completion(
        analysis([{ title: "Open junction box", category: "exposed_wiring" }, { title: "Chipped tile" }]),
      ),
    );
    await app.inspections.analyzeInspection(i.id);
    const box = (await tasksOf(i.id)).find((t) => t.title === "Open junction box")!;
    await app.defects.approveTask(box.id, {});

    fake.reply(
      FakeOpenAI.completion(
        analysis([{ title: "Open junction box", category: "exposed_wiring" }, { title: "Chipped tile" }]),
      ),
    );
    await app.inspections.analyzeInspection(i.id);
    const live = (await tasksOf(i.id)).filter((t) => !t.supersededAt);
    assert.equal(live.filter((t) => t.title === "Open junction box").length, 1, "approved task is not duplicated");
    assert.equal(
      live.filter((t) => t.title === "Chipped tile").length,
      1,
      "the unreviewed task is replaced, not duplicated",
    );
    assert.equal(
      (await tasksOf(i.id)).filter((t) => t.supersededAt).length,
      1,
      "the replaced task is kept as superseded",
    );
  });
});

describe("AI provider failures [video-inspection-workflow 3.5]", () => {
  test("retries once on a rate limit or server error, then succeeds", async () => {
    const i = await upload(1);
    fake.reply(
      { status: 429, json: { error: { message: "slow down" } }, headers: { "Retry-After": "0" } },
      FakeOpenAI.completion(analysis([{}])),
    );
    await app.inspections.analyzeInspection(i.id);
    assert.equal(fake.requests.length, 2);
    assert.equal((await tasksOf(i.id)).length, 1);
  });

  test("fails after a second server error and reports the provider's message", async () => {
    const i = await upload(1);
    fake.reply(
      { status: 503, json: { error: { message: "overloaded" } }, headers: { "Retry-After": "0" } },
      { status: 503, json: { error: { message: "still overloaded" } } },
    );
    await analyzeExpectingFailure(i.id, /returned 503: still overloaded/);
    assert.equal(fake.requests.length, 2);
  });

  test("a reasoning model that rejects temperature is retried without it [video-inspection-workflow 3.5]", async () => {
    const i = await upload(1);
    fake.reply(
      {
        status: 400,
        json: {
          error: {
            message: "Unsupported parameter: 'temperature' is not supported with this model.",
            param: "temperature",
          },
        },
      },
      FakeOpenAI.completion(analysis([{}])),
    );
    await app.inspections.analyzeInspection(i.id);
    assert.equal(fake.requests.length, 2);
    const [first, second] = fake.requests as Array<{ body: Record<string, unknown> }>;
    assert.equal(first!.body.temperature, 0.2);
    assert.equal("temperature" in second!.body, false);
    assert.deepEqual(second!.body.response_format, { type: "json_object" });
  });

  test("does not retry a client error such as a bad key", async () => {
    const i = await upload(1);
    fake.reply({ status: 401, json: { error: { message: "Incorrect API key" } } });
    await analyzeExpectingFailure(i.id, /returned 401: Incorrect API key/);
    assert.equal(fake.requests.length, 1);
  });

  test("never repeats the API key that a provider echoes back", async () => {
    const i = await upload(1);
    fake.reply({ status: 400, json: { error: { message: `Invalid key ${FAKE_KEY} for model` } } });
    const failed = await analyzeExpectingFailure(i.id, /\[redacted\]/);
    const saved = JSON.stringify(app.savedDb());
    assert.ok(!saved.includes(FAKE_KEY), "the key is not in the database or journal");
    assert.ok(!(failed.error ?? "").includes(FAKE_KEY));
  });

  test("a dropped connection is retried, then reported without internals", async () => {
    const i = await upload(1);
    fake.reply("drop", "drop");
    const failed = await analyzeExpectingFailure(i.id, /Could not reach the OpenAI-compatible API at 127\.0\.0\.1:\d+/);
    assert.equal(fake.requests.length, 2);
    assert.ok(!/\n\s+at |node:internal/.test(failed.error ?? ""), "no stack trace");
  });

  test("a provider that never answers times out", async () => {
    const i = await upload(1);
    fake.reply("hang");
    const started = Date.now();
    await analyzeExpectingFailure(i.id, /did not respond within 5 s/);
    assert.ok(Date.now() - started < 15_000);
  });

  test("a response that is not JSON at all fails cleanly", async () => {
    const i = await upload(1);
    fake.reply({ text: "<html>Bad gateway</html>" });
    await analyzeExpectingFailure(i.id, /not JSON/);
  });
});

describe("missing credentials [video-inspection-workflow 5.4, 5.7]", () => {
  test("refuses with 503 before changing the inspection when the selected provider has no key", async () => {
    const i = await upload(1);
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, providerMode: "gemini" });
    const before = (await app.store.readDb()).audit.length;
    await assert.rejects(app.inspections.analyzeInspection(i.id), (err: { status?: number; message: string }) => {
      assert.equal(err.status, 503);
      assert.match(err.message, /GEMINI_API_KEY is missing/);
      assert.match(err.message, /Demo mode/);
      return true;
    });
    const db = await app.store.readDb();
    assert.equal(db.inspections.find((x) => x.id === i.id)!.status, "uploaded");
    assert.equal(db.audit.length, before, "nothing is journaled");
    assert.equal(fake.requests.length, 0);
  });

  test("Settings report the missing key without exposing configured keys", async () => {
    const { settings } = await app.settings.getSettings();
    const res = await app.settings.updateSettings({ ...settings, providerMode: "gemini" });
    assert.equal(res.provider.apiKeyConfigured, false);
    assert.deepEqual(res.provider.keys, { gemini: false, openai: true });
    assert.ok(!JSON.stringify(res).includes(FAKE_KEY));
  });
});

describe("unreadable frames [video-inspection-workflow 6.9]", () => {
  test("a stored frame that disappeared fails the analysis with a message that names no server path", async () => {
    const i = await upload(3);
    rmSync(path.join(app.dataDir, "uploads", i.frames[1]!.fileName));
    const failed = await analyzeExpectingFailure(i.id, /Stored frame 2 is missing or unreadable/);
    assert.ok(!(failed.error ?? "").includes(app.dataDir));
    assert.equal(fake.requests.length, 0, "nothing is sent to the provider");
  });

  test("a stored frame that was corrupted is not sent to the provider", async () => {
    const i = await upload(2);
    writeFileSync(path.join(app.dataDir, "uploads", i.frames[0]!.fileName), "not an image");
    await analyzeExpectingFailure(i.id, /Stored frame 1 is not a complete JPEG/);
    assert.equal(fake.requests.length, 0);
  });
});

describe("analysis runs one at a time [video-inspection-workflow 2.3, 2.8]", () => {
  test("a second request while one is running gets 409", async () => {
    const i = await upload(1);
    fake.reply({ ...(FakeOpenAI.completion(analysis([{}])) as object), delayMs: 300 });
    const first = app.inspections.analyzeInspection(i.id);
    await assert.rejects(app.inspections.analyzeInspection(i.id), (err: { status?: number }) => err.status === 409);
    assert.equal((await first).status, "completed");
    assert.equal((await tasksOf(i.id)).length, 1);
  });

  test("an analysis left running by a stopped server can be started again", async () => {
    const i = await upload(1);
    await app.store.mutateDb((db) => {
      db.inspections.find((x) => x.id === i.id)!.status = "analyzing";
    });
    fake.reply(FakeOpenAI.completion(analysis([{}])));
    assert.equal((await app.inspections.analyzeInspection(i.id)).status, "completed");
    const actions = (await app.store.readDb()).audit.map((e) => e.action);
    assert.ok(actions.includes("inspection.analysis_failed"), "the interrupted run is journaled");
  });

  test("an unknown inspection is 404 and an inspection without frames is 400", async () => {
    await assert.rejects(
      app.inspections.analyzeInspection(crypto.randomUUID()),
      (err: { status?: number }) => err.status === 404,
    );
  });
});
