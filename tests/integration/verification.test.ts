import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  body,
  bootApp,
  FakeOpenAI,
  fixtureFile,
  frameUploads,
  params,
  rejectsWith,
  request,
  seedTasks,
  uploadForm,
  videoFile,
  type App,
} from "./harness";

let app: App;
let fake: FakeOpenAI;
let verifyRoute: typeof import("@/app/api/defects/[id]/verifications/route");
let overrideRoute: typeof import("@/app/api/verifications/[id]/override/route");

before(async () => {
  app = await bootApp({ fakeOpenAI: true });
  fake = app.fake!;
  verifyRoute = await import("@/app/api/defects/[id]/verifications/route");
  overrideRoute = await import("@/app/api/verifications/[id]/override/route");
});
after(() => app.shutdown());
beforeEach(() => app.reset());

/** Provider comparison result with sensible defaults. */
const result = (over: Record<string, unknown> = {}) =>
  FakeOpenAI.completion({
    verdict: "verified",
    confidence: 0.9,
    reasoning: "The crack seen in BEFORE no longer appears in AFTER 1; the wall is patched and painted.",
    sameLocation: "yes",
    evidenceQuality: "good",
    bestAfterFrameIndex: 1,
    observations: [{ afterFrameIndex: 1, finding: "Patched and painted", kind: "resolved" }],
    remainingDamage: [],
    limitations: ["Lighting differs between visits"],
    ...over,
  });

/** A task with a submitted repair. `finding` overrides the scripted finding. */
async function submittedTask(finding: Record<string, unknown> = {}) {
  const { tasks, inspection } = await seedTasks(app, [
    { title: "Diagonal crack at window", category: "wall_crack", severity: "major", frameIndex: 1, ...finding },
  ]);
  const task = tasks[0]!;
  const contractor = (await app.store.readDb()).contractors[0]!;
  await app.defects.approveTask(task.id, { contractorId: contractor.id });
  await app.defects.updateDefect(task.id, { status: "in_progress" });
  await app.defects.updateDefect(task.id, { status: "repair_submitted" });
  return { task, inspection };
}

const followUpVideo = () => ({
  kind: "video" as const,
  file: fixtureFile("follow-up.webm", "video/webm"),
  frames: frameUploads(3, 6),
  durationSec: 6,
});
const photos = (n = 2) => ({ kind: "images" as const, frames: frameUploads(n, n) });
const statusOf = async (id: string) => (await app.defects.getDefect(id))!.defect.status;
const actions = async () => (await app.store.readDb()).audit.map((e) => e.action);

describe("follow-up video processing and before/after comparison [repair-verification 1–2]", () => {
  test("stores the follow-up, sends BEFORE and AFTER images, and records the result", async () => {
    const { task, inspection } = await submittedTask();
    fake.reply(result());
    const v = await app.verifications.verifyRepair(task.id, followUpVideo());

    assert.equal(v.sourceType, "video");
    assert.equal(v.video?.mimeType, "video/webm");
    assert.equal(v.frames.length, 3);
    assert.equal(v.before?.fileName, inspection.frames[1]!.fileName, "original evidence is the defect's frame");
    assert.ok(app.uploads().includes(v.video!.fileName));

    const text = fake.lastText();
    assert.match(text[0]!, /Diagonal crack at window/);
    assert.deepEqual(text.slice(1), ["BEFORE", "AFTER 0", "AFTER 1", "AFTER 2"]);
    assert.equal(fake.lastImageCount(), 4);

    assert.equal(v.outcome, "visually_verified");
    assert.equal(await statusOf(task.id), "visually_verified");
    const all = await actions();
    const started = all.lastIndexOf("verification.started");
    assert.ok(started >= 0 && all.indexOf("verification.completed", started) > started, "started, then completed");
    const completed = (await app.store.readDb()).audit.findLast((e) => e.action === "verification.completed")!;
    assert.deepEqual(
      completed.media.map((m) => m.label),
      ["Original", "Follow-up"],
    );
  });

  test("not fixed → Unresolved; the contractor can resubmit and a second attempt is recorded", async () => {
    const { task } = await submittedTask();
    fake.reply(
      result({
        verdict: "not_fixed",
        remainingDamage: ["Crack still visible"],
        observations: [{ afterFrameIndex: 0, finding: "Crack", kind: "remaining_damage" }],
      }),
    );
    const first = await app.verifications.verifyRepair(task.id, photos());
    assert.equal(first.outcome, "unresolved");
    assert.equal(await statusOf(task.id), "unresolved");
    assert.ok((await actions()).includes("defect.unresolved"));

    await app.defects.updateDefect(task.id, { status: "repair_submitted" });
    fake.reply(result());
    await app.verifications.verifyRepair(task.id, photos());
    const { verifications } = (await app.defects.getDefect(task.id))!;
    assert.equal(verifications.length, 2);
    assert.match(
      (await app.store.readDb()).audit.findLast((e) => e.action === "verification.completed")!.message,
      /#2/,
    );
  });

  const toReview: Array<[string, Record<string, unknown>, RegExp]> = [
    ["low confidence", { confidence: 0.4 }, /below the 60% threshold/],
    ["a different location", { sameLocation: "no" }, /same location/],
    ["an unconfirmed location", { sameLocation: "unclear" }, /could not be confirmed/],
    ["poor evidence", { evidenceQuality: "poor" }, /too unclear/],
    ["an inconclusive verdict", { verdict: "inconclusive" }, /inconclusive/],
  ];
  for (const [name, over, reason] of toReview) {
    test(`${name} → Human review required`, async () => {
      const { task } = await submittedTask();
      fake.reply(result(over));
      const v = await app.verifications.verifyRepair(task.id, photos());
      assert.equal(v.outcome, "human_review_required");
      assert.match(v.outcomeReasons.join(" "), reason);
      assert.equal(await statusOf(task.id), "requires_human_review");
    });
  }

  test("frame references outside the follow-up are dropped or clamped", async () => {
    const { task } = await submittedTask();
    fake.reply(
      result({
        bestAfterFrameIndex: 7,
        observations: [
          { afterFrameIndex: 0, finding: "ok", kind: "resolved" },
          { afterFrameIndex: 5, finding: "out of range", kind: "resolved" },
        ],
      }),
    );
    const v = await app.verifications.verifyRepair(task.id, photos(2));
    assert.equal(v.bestAfterIndex, 1);
    assert.deepEqual(
      v.observations.map((o) => o.afterFrameIndex),
      [0],
    );
  });

  test("compliance or safety language in the provider text gets a limitation", async () => {
    const { task } = await submittedTask();
    fake.reply(result({ reasoning: "The wall is repaired and now meets building code." }));
    const v = await app.verifications.verifyRepair(task.id, photos());
    assert.ok(v.limitations.some((l) => /only as a visual observation/.test(l)));
  });
});

describe("conflicting repair results [repair-verification 3.6, 1.9]", () => {
  test("verified with remaining damage goes to human review", async () => {
    const { task } = await submittedTask();
    fake.reply(result({ remainingDamage: ["Hairline crack still visible at the top"] }));
    const v = await app.verifications.verifyRepair(task.id, photos());
    assert.equal(v.outcome, "human_review_required");
    assert.match(v.outcomeReasons[0]!, /also lists remaining damage/);
  });

  test("verified with a new issue goes to human review", async () => {
    const { task } = await submittedTask();
    fake.reply(
      result({ observations: [{ afterFrameIndex: 0, finding: "Paint drip on the floor", kind: "new_issue" }] }),
    );
    assert.equal((await app.verifications.verifyRepair(task.id, photos())).outcome, "human_review_required");
  });

  test("not fixed while every observation is resolved goes to human review", async () => {
    const { task } = await submittedTask();
    fake.reply(result({ verdict: "not_fixed" }));
    const v = await app.verifications.verifyRepair(task.id, photos());
    assert.equal(v.outcome, "human_review_required");
    assert.match(v.outcomeReasons[0]!, /every observation it lists is resolved/);
  });

  test("two uploads for the same task at once: the second is refused with 409", async () => {
    const { task } = await submittedTask();
    fake.reply({ ...(result() as object), delayMs: 300 });
    const first = app.verifications.verifyRepair(task.id, photos());
    await rejectsWith(app.verifications.verifyRepair(task.id, photos()), 409, /already running/);
    assert.equal((await first).outcome, "visually_verified");
    assert.equal((await app.defects.getDefect(task.id))!.verifications.length, 1);
  });
});

describe("missing verification evidence [repair-verification 1.2–1.4]", () => {
  test("photos without any images are refused", async () => {
    const { task } = await submittedTask();
    await rejectsWith(
      app.verifications.verifyRepair(task.id, { kind: "images", frames: [] }),
      400,
      /Attach the frames/,
    );
    assert.equal(await statusOf(task.id), "repair_submitted");
  });

  test("a follow-up video without extracted frames is refused and stores nothing", async () => {
    const { task } = await submittedTask();
    const before = app.uploads();
    await rejectsWith(
      app.verifications.verifyRepair(task.id, { ...followUpVideo(), frames: [] }),
      400,
      /Attach the frames/,
    );
    assert.deepEqual(app.uploads(), before);
  });

  test("an invalid follow-up video is refused before its frames are saved", async () => {
    const { task } = await submittedTask();
    const before = app.uploads();
    await rejectsWith(
      app.verifications.verifyRepair(task.id, { ...followUpVideo(), file: videoFile("text/plain", "notes.txt") }),
      400,
      /Unsupported file type/,
    );
    assert.deepEqual(app.uploads(), before);
  });

  test("the route refuses source=video without a video file", async () => {
    const { task } = await submittedTask();
    const form = uploadForm({ source: "video" }, null, frameUploads(2));
    const res = await body(
      await verifyRoute.POST(
        request(`/api/defects/${task.id}/verifications`, { method: "POST", body: form }),
        params({ id: task.id }),
      ),
    );
    assert.equal(res.status, 400);
    assert.match(res.error!.message, /Attach a follow-up video/);
  });

  test("a task without a submitted repair cannot be verified", async () => {
    const { tasks } = await seedTasks(app, [{ title: "Not started" }]);
    await rejectsWith(app.verifications.verifyRepair(tasks[0]!.id, photos()), 409, /Only submitted repairs/);
  });

  test("seeded sample evidence is refused for a real inspection", async () => {
    const { task } = await submittedTask();
    await rejectsWith(
      app.verifications.verifyRepair(task.id, { kind: "sample" }),
      400,
      /only available for sample tasks/,
    );
  });

  test("an unknown task is 404", async () => {
    await rejectsWith(app.verifications.verifyRepair(crypto.randomUUID(), photos()), 404);
  });

  test("if the original evidence frame is gone, the comparison runs on the follow-up alone", async () => {
    const { task, inspection } = await submittedTask();
    rmSync(path.join(app.dataDir, "uploads", inspection.frames[1]!.fileName));
    fake.reply(result({ evidenceQuality: "partial" }));
    const v = await app.verifications.verifyRepair(task.id, photos());
    assert.equal(fake.lastImageCount(), 2, "only AFTER images are sent");
    assert.match(fake.lastText()[0]!, /No original evidence image is available/);
    assert.ok(v.before, "the record still names the original evidence");
  });
});

describe("provider failures during verification [repair-verification 1.8]", () => {
  test("a failed comparison restores the previous status and is journaled", async () => {
    const { task } = await submittedTask();
    fake.reply(
      { status: 500, json: { error: { message: "boom" } }, headers: { "Retry-After": "0" } },
      { status: 500, json: { error: { message: "boom again" } } },
    );
    await rejectsWith(app.verifications.verifyRepair(task.id, photos()), 502, /boom again/);
    assert.equal(await statusOf(task.id), "repair_submitted");
    assert.equal((await actions()).at(-1), "verification.failed");
    assert.equal((await app.defects.getDefect(task.id))!.verifications.length, 0);
  });

  test("an invalid comparison result is rejected whole", async () => {
    const { task } = await submittedTask();
    fake.reply(result({ verdict: "approved" }));
    await rejectsWith(app.verifications.verifyRepair(task.id, photos()), 502, /did not match the required format/);
    assert.equal(await statusOf(task.id), "repair_submitted");
  });

  test("missing credentials are refused with 503 before the status changes", async () => {
    const { task } = await submittedTask();
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, providerMode: "gemini" });
    await rejectsWith(app.verifications.verifyRepair(task.id, photos()), 503, /GEMINI_API_KEY/);
    assert.equal(await statusOf(task.id), "repair_submitted");
  });
});

describe("human review workflow [repair-verification 4, audit-journal-history 3]", () => {
  async function inReview(finding: Record<string, unknown> = {}, over: Record<string, unknown> = { confidence: 0.4 }) {
    const { task } = await submittedTask(finding);
    fake.reply(result(over));
    const v = await app.verifications.verifyRepair(task.id, photos());
    assert.equal(v.outcome, "human_review_required");
    return { task, v };
  }
  const override = (id: string, json: unknown) =>
    overrideRoute.POST(request(`/api/verifications/${id}/override`, { method: "POST", json }), params({ id }));

  test("an inspector decision needs a reason and is appended; the provider result is kept", async () => {
    const { task, v } = await inReview();
    assert.equal((await override(v.id, { verdict: "verified" })).status, 400);
    assert.equal((await override(v.id, { verdict: "verified", reason: "   " })).status, 400);
    const res = await body<{ decisions: Array<{ kind: string; verdict: string }>; outcome: string; verdict: string }>(
      await override(v.id, { verdict: "verified", reason: "Walked it; patch is flush" }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.data.outcome, "human_review_required", "original outcome unchanged");
    assert.equal(res.data.verdict, "verified");
    assert.equal(res.data.decisions.length, 1);
    assert.equal(res.data.decisions[0]!.kind, "approval", "agreeing with the provider verdict is an approval");
    assert.equal(await statusOf(task.id), "visually_verified");
    assert.ok((await actions()).includes("verification.approved"));
  });

  test("overriding to not fixed marks the task Unresolved and keeps both results", async () => {
    const { task, v } = await inReview();
    await app.verifications.overrideVerification(v.id, "not_fixed", "Crack reopened at the corner");
    const { verifications } = (await app.defects.getDefect(task.id))!;
    assert.equal(verifications[0]!.decisions[0]!.kind, "override");
    assert.equal(verifications[0]!.verdict, "verified");
    assert.equal(await statusOf(task.id), "unresolved");
    assert.equal((await actions()).at(-1), "defect.unresolved");
  });

  test("a later decision is appended after the first", async () => {
    const { v } = await inReview();
    await app.verifications.overrideVerification(v.id, "verified", "Looks good");
    await app.verifications.overrideVerification(v.id, "not_fixed", "Second look: gap at the top");
    const saved = (await app.store.readDb()).verifications.find((x) => x.id === v.id)!;
    assert.deepEqual(
      saved.decisions.map((d) => d.verdict),
      ["verified", "not_fixed"],
    );
  });

  test("only the latest verification of a task can be decided", async () => {
    const { task, v } = await inReview();
    await app.verifications.overrideVerification(v.id, "not_fixed", "Still cracked");
    await app.defects.updateDefect(task.id, { status: "repair_submitted" });
    fake.reply(result({ confidence: 0.4 }));
    await app.verifications.verifyRepair(task.id, photos());
    await rejectsWith(app.verifications.overrideVerification(v.id, "verified", "Old one"), 409, /latest verification/);
  });

  test("safety-critical repairs need a person's acknowledged approval", async () => {
    const { task, v } = await inReview(
      { title: "Open junction box", category: "exposed_wiring", severity: "critical" },
      {},
    );
    assert.equal(v.safetyCritical, true);
    assert.equal(v.requiresHumanApproval, true);
    await rejectsWith(
      app.verifications.overrideVerification(v.id, "verified", "Electrician confirmed"),
      400,
      /acknowledgment/,
    );
    await app.verifications.overrideVerification(v.id, "verified", "Electrician confirmed", true);
    const saved = (await app.store.readDb()).verifications.find((x) => x.id === v.id)!;
    assert.equal(saved.decisions[0]!.acknowledgedSafety, true);
    assert.equal(await statusOf(task.id), "visually_verified");
  });

  test("a task with a verification is decided on the verification, not by a status edit", async () => {
    const { task } = await inReview();
    await rejectsWith(
      app.defects.updateDefect(task.id, { status: "visually_verified", reason: "Checked" }),
      409,
      /Human decision panel/,
    );
    await rejectsWith(app.defects.updateDefect(task.id, { status: "unresolved", reason: "Checked" }), 409);
  });

  test("an unknown verification is 404 and a malformed id is 400", async () => {
    assert.equal((await override(crypto.randomUUID(), { verdict: "verified", reason: "x" })).status, 404);
    assert.equal((await override("nope", { verdict: "verified", reason: "x" })).status, 400);
  });
});
