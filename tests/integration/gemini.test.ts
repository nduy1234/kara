import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { analysis, bootApp, FAKE_KEY, FakeOpenAI, frameUploads, rejectsWith, videoFile, type App } from "./harness";

/**
 * The Gemini provider through the real @google/genai SDK, pointed at a local fake endpoint with the
 * SDK's own GOOGLE_GEMINI_BASE_URL setting. No network, no real key.
 */
let app: App;
let fake: FakeOpenAI;

before(async () => {
  app = await bootApp({ fakeGemini: true, aiTimeoutSec: 5 });
  fake = app.fake!;
});
after(() => app.shutdown());
beforeEach(() => app.reset());

async function upload() {
  const projectId = (await app.store.readDb()).projects[0]!.id;
  return app.inspections.createInspection({
    file: videoFile(),
    frames: frameUploads(2, 20),
    title: "Gemini walkthrough",
    projectId,
    location: "Roof",
    inspector: "QA",
    durationSec: 20,
  });
}

describe("Gemini provider [video-inspection-workflow 5.1, 3.5]", () => {
  test("auto mode uses Gemini; frames go as labeled inline JPEGs with the key in a header", async () => {
    const i = await upload();
    fake.reply(FakeOpenAI.gemini(analysis([{ title: "Ponding water", category: "water_damage", frameIndex: 1 }])));
    const done = await app.inspections.analyzeInspection(i.id);
    assert.equal(done.provider, "gemini");
    const req = fake.requests.at(-1)!;
    assert.match(req.path, /^\/v1beta\/models\/gemini-3\.8-flash:generateContent/);
    assert.equal(
      (req.body as { generationConfig?: { temperature?: number } }).generationConfig?.temperature,
      undefined,
    );
    assert.equal(req.headers["x-goog-api-key"], FAKE_KEY);
    const parts = req.body.contents![0]!.parts;
    assert.deepEqual(
      parts.filter((p) => p.text?.startsWith("Frame ")).map((p) => p.text),
      i.frames.map((f, n) => `Frame ${n} at ${f.timestampSec.toFixed(1)}s`),
    );
    assert.equal(parts.filter((p) => p.inlineData?.mimeType === "image/jpeg").length, 2);
    const tasks = (await app.store.readDb()).defects.filter((d) => d.inspectionId === i.id);
    assert.equal(tasks[0]!.evidenceImage, i.frames[1]!.fileName);
  });

  test("a retired model name saved in Settings is replaced by the current default [video-inspection-workflow 5.9]", async () => {
    const { settings } = await app.settings.getSettings();
    const status = await app.settings.updateSettings({ ...settings, model: "gemini-2.5-flash" });
    assert.equal(status.provider.model, "gemini-3.8-flash");
    assert.match(status.provider.reason, /gemini-2\.5-flash was retired/);
    const i = await upload();
    fake.reply(FakeOpenAI.gemini(analysis([{}])));
    await app.inspections.analyzeInspection(i.id);
    assert.match(fake.requests.at(-1)!.path, /models\/gemini-3\.8-flash:generateContent/);
    assert.equal((await app.store.readDb()).inspections.find((x) => x.id === i.id)!.model, "gemini-3.8-flash");
  });

  test("an older model that still works keeps a low temperature", async () => {
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, model: "gemini-2.9-custom" });
    const i = await upload();
    fake.reply(FakeOpenAI.gemini(analysis([{}])));
    await app.inspections.analyzeInspection(i.id);
    const body = fake.requests.at(-1)!.body as { generationConfig?: { temperature?: number } };
    assert.equal(body.generationConfig?.temperature, 0.2);
  });

  test("a 503 is retried once", async () => {
    const i = await upload();
    fake.reply(
      { status: 503, json: { error: { code: 503, message: "overloaded", status: "UNAVAILABLE" } } },
      FakeOpenAI.gemini(analysis([{}])),
    );
    assert.equal((await app.inspections.analyzeInspection(i.id)).status, "completed");
    assert.equal(fake.requests.length, 2);
  });

  test("a rejected key fails cleanly and the key is never repeated", async () => {
    const i = await upload();
    fake.reply({
      status: 400,
      json: { error: { code: 400, message: `API key not valid: ${FAKE_KEY}`, status: "INVALID_ARGUMENT" } },
    });
    await rejectsWith(app.inspections.analyzeInspection(i.id), 502, /Gemini request failed/);
    assert.equal(fake.requests.length, 1, "client errors are not retried");
    assert.ok(!JSON.stringify(app.savedDb()).includes(FAKE_KEY));
  });

  test("a Gemini endpoint that never answers times out", async () => {
    const i = await upload();
    fake.reply("hang");
    await rejectsWith(app.inspections.analyzeInspection(i.id), 502, /Gemini did not respond within 5 s/);
  });

  test("an empty or non-JSON answer fails the analysis", async () => {
    const i = await upload();
    fake.reply(FakeOpenAI.gemini("Sorry, I cannot help with that."));
    await rejectsWith(app.inspections.analyzeInspection(i.id), 502, /Gemini returned output that is not valid JSON/);
  });
});
