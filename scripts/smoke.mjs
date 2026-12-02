// End-to-end smoke test against a running server in Demo mode (no AI credentials).
import { createHash } from "node:crypto";
// Usage: BASE_URL=http://localhost:3000 node scripts/smoke.mjs
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;

function check(cond, label) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures++;
}

async function json(path, init) {
  const res = await fetch(BASE + path, init);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const patch = (id, payload) =>
  json(`/api/defects/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

const jpeg = (n) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(256).fill(n % 255), 0xff, 0xd9])], {
    type: "image/jpeg",
  });

/** Multipart body with a (fake) video and `frame:<ms>` JPEG fields, as the browser sends. */
function upload(
  extra = {},
  { type = "video/mp4", name = "walkthrough.mp4", frames = [2, 8, 15, 23, 31, 40, 52, 61, 75, 84] } = {},
) {
  const form = new FormData();
  // Container header so the server's signature check passes: EBML for WebM, an ftyp box otherwise.
  const bytes = new Uint8Array(64 * 1024).fill(7);
  bytes.set(/webm/.test(type) ? [0x1a, 0x45, 0xdf, 0xa3] : [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
  form.set("video", new Blob([bytes], { type }), name);
  for (const [k, v] of Object.entries(extra)) form.set(k, String(v));
  for (const t of frames) form.append(`frame:${Math.round(t * 1000)}`, jpeg(t), `f${t}.jpg`);
  return form;
}

const CATEGORIES = [
  "wall_crack",
  "water_damage",
  "exposed_wiring",
  "missing_materials",
  "installation_issue",
  "damaged_surface",
  "incomplete_finishing",
];

const projects = await json("/api/projects");
check(projects.status === 200 && projects.body.data.length > 0, "seeded projects available");
const projectId = projects.body.data[0].id;

// Seeded sample data is labeled and uses the engine categories.
const seeded = (await json("/api/defects?all=1")).body.data;
check(
  seeded.length >= 7 && seeded.every((d) => CATEGORIES.includes(d.category)),
  "seeded defects use engine categories [defect-detection-evidence 1.2]",
);
check(
  seeded.every((d) => d.evidenceImage?.startsWith("samples/")),
  "seeded defects carry sample illustrations",
);
const sampleImg = await fetch(`${BASE}/${seeded[0].evidenceImage}`);
check(
  sampleImg.status === 200 && (sampleImg.headers.get("content-type") ?? "").includes("svg"),
  "sample illustration is served",
);

// Upload validation [video-inspection-workflow 1].
check(
  (
    await json("/api/inspections", {
      method: "POST",
      body: upload({ title: "Bad", projectId }, { type: "text/plain", name: "notes.txt" }),
    })
  ).status === 400,
  "rejects non-video upload [video-inspection-workflow 1.3]",
);
check(
  (
    await json("/api/inspections", {
      method: "POST",
      body: upload({ title: "No frames", projectId, durationSec: 90 }, { frames: [] }),
    })
  ).status === 400,
  "rejects upload without extracted frames [video-inspection-workflow 6]",
);
const badFrame = upload({ title: "Bad frame", projectId, durationSec: 90 }, { frames: [] });
badFrame.append("frame:1000", new Blob([new Uint8Array(64).fill(1)], { type: "image/jpeg" }), "x.jpg");
check(
  (await json("/api/inspections", { method: "POST", body: badFrame })).status === 400,
  "rejects non-JPEG frame [security-privacy-testing 3.4]",
);
check(
  (
    await json("/api/inspections", {
      method: "POST",
      body: upload({ title: "Late frame", projectId, durationSec: 10 }, { frames: [2, 30] }),
    })
  ).status === 400,
  "rejects frame past end of video",
);
check(
  (
    await json("/api/inspections", {
      method: "POST",
      body: upload(
        { title: "Too many", projectId, durationSec: 90 },
        { frames: Array.from({ length: 30 }, (_, i) => i + 1) },
      ),
    })
  ).status === 400,
  "rejects more than 24 frames",
);

// A rejected upload stores nothing, not even its frames [video-inspection-workflow 1.3, QA-4].
if (process.env.DATA_DIR) {
  const { readdir } = await import("node:fs/promises");
  const uploadsDir = `${process.env.DATA_DIR}/uploads`;
  const count = async () => (await readdir(uploadsDir).catch(() => [])).length;
  const beforeReject = await count();
  await json("/api/inspections", {
    method: "POST",
    body: upload({ title: "Rejected", projectId, durationSec: 90 }, { type: "text/plain", name: "notes.txt" }),
  });
  check((await count()) === beforeReject, "a rejected video upload leaves no files in uploads [QA-4]");
} else {
  check(true, "DATA_DIR not set; upload-folder check skipped");
}
const m4v = await json("/api/inspections", {
  method: "POST",
  body: upload({ title: "M4V walkthrough", projectId, durationSec: 90 }, { type: "video/x-m4v", name: "walk.m4v" }),
});
check(
  m4v.status === 201 && m4v.body.data.video?.fileName.endsWith(".mp4"),
  "accepts .m4v video, stored as MP4 [video-inspection-workflow 1.2, QA-3]",
);
check(
  (await patch("not-a-uuid", { priority: 2 })).status === 400,
  "a malformed record id is rejected with 400 [security-privacy-testing 2.2, QA-8]",
);

const created = await json("/api/inspections", {
  method: "POST",
  body: upload({ title: "Smoke walkthrough", projectId, location: "Level 1", durationSec: 90 }),
});
check(
  created.status === 201 && created.body.data.status === "uploaded",
  "uploads inspection video [video-inspection-workflow 1.1]",
);
check(
  created.body.data.frames?.length === 10 &&
    created.body.data.frames.every((f, i, a) => i === 0 || f.timestampSec > a[i - 1].timestampSec),
  "stores frames sorted by timestamp",
);
const inspectionId = created.body.data.id;

const analyzed = await json(`/api/inspections/${inspectionId}/analyze`, { method: "POST" });
check(
  analyzed.status === 200 && analyzed.body.data.status === "completed",
  "analysis completes [video-inspection-workflow 2.5]",
);
check(
  analyzed.body.data.provider === "demo" &&
    /Demo mode/.test(analyzed.body.data.summary) &&
    /No AI analysis/.test(analyzed.body.data.summary),
  "demo results are labeled as simulated [video-inspection-workflow 5.5]",
);

const detail = await json(`/api/inspections/${inspectionId}`);
const defects = detail.body.data.defects;
const frameNames = new Set(created.body.data.frames.map((f) => f.fileName));
const frameTimes = new Set(created.body.data.frames.map((f) => f.timestampSec));
check(defects.length >= 3, "analysis produced findings");
check(
  defects.every(
    (d) =>
      d.id &&
      d.projectId === projectId &&
      d.inspectionId === inspectionId &&
      CATEGORIES.includes(d.category) &&
      d.description &&
      ["critical", "major", "minor"].includes(d.severity) &&
      d.confidence >= 0 &&
      d.confidence <= 1 &&
      frameTimes.has(d.timestampSec) &&
      frameNames.has(d.evidenceImage) &&
      d.recommendation &&
      d.detectedAt,
  ),
  "every finding has all required fields, evidence frame, and frame timestamp [defect-detection-evidence 1.1]",
);
const frameImg = await fetch(`${BASE}/api/media/${defects[0].evidenceImage}`);
check(
  frameImg.status === 200 && frameImg.headers.get("content-type") === "image/jpeg",
  "evidence frame is served as JPEG",
);

const audit0 = (await json(`/api/audit?entityId=${inspectionId}`)).body.data;
check(
  audit0.some((e) => e.action === "inspection.analyzed" && e.actor === "Demo mode" && /simulated/.test(e.message)),
  "audit labels demo analysis as simulated",
);

// ---------- Repair tasks [repair-coordination] ----------
const threshold = (await json("/api/settings")).body.data.settings.confidenceThreshold;
check(
  defects.every((d) =>
    d.confidence < threshold ? d.status === "requires_human_review" : d.status === "awaiting_review",
  ),
  "findings become tasks: Awaiting review, or Requires human review below threshold [repair-coordination 1.3]",
);
check(
  defects.every(
    (d) => [1, 2, 3, 4].includes(d.priority) && d.suggestedTrade && /^\d{4}-\d{2}-\d{2}$/.test(d.suggestedDueDate),
  ),
  "tasks carry priority, suggested trade, and suggested due date [repair-coordination 1.2]",
);
check(
  defects.every((d) => d.contractorId === null && d.approvedAt === null && d.dueDate === null),
  "no task is assigned without approval [repair-coordination 5.3]",
);
const auditAfterAnalysis = (await json("/api/audit")).body.data;
check(
  defects.every(
    (d) =>
      auditAfterAnalysis.some((e) => e.action === "task.created" && e.entityId === d.id) &&
      auditAfterAnalysis.some((e) => e.action === "defect.detected" && e.entityId === d.id),
  ),
  "detection and task creation are journaled per task",
);

// Coordinator is read-only.
const snapshot = JSON.stringify((await json("/api/defects?all=1")).body.data);
const auditCount = auditAfterAnalysis.length;
const plan = await json("/api/coordinator");
check(
  plan.status === 200 &&
    plan.body.data.queue.length > 0 &&
    plan.body.data.queue.every((i) => i.action?.label && typeof i.action.urgency === "number"),
  "coordinator ranks tasks with a next action [repair-coordination 4.1]",
);
check(
  plan.body.data.overdue.length >= 1 && plan.body.data.overdue.every((i) => i.overdueDays > 0),
  "coordinator identifies overdue repairs [repair-coordination 4.2]",
);
check(
  JSON.stringify((await json("/api/defects?all=1")).body.data) === snapshot &&
    (await json("/api/audit")).body.data.length === auditCount,
  "reading the coordinator changes nothing [repair-coordination 5.2]",
);

const contractors = (await json("/api/contractors")).body.data;
const contractorId = contractors[0].id;
// Explicitly approved coordinator suggestion.
const suggestionTarget = plan.body.data.awaitingApproval.find((i) => i.suggestedContractor);
const pool = (await json("/api/defects")).body.data.filter(
  (d) => ["awaiting_review", "requires_human_review"].includes(d.status) && d.id !== suggestionTarget?.defectId,
);
const [taskA, taskB, taskC] = pool;
check(pool.length >= 4, `enough tasks under review for the workflow checks (${pool.length})`);
if (suggestionTarget) {
  const applied = await json("/api/coordinator/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defectIds: [suggestionTarget.defectId], kind: "assign" }),
  });
  const after = (await json(`/api/defects/${suggestionTarget.defectId}`)).body.data.defect;
  check(
    applied.status === 200 &&
      applied.body.data.applied.length === 1 &&
      after.status === "assigned" &&
      after.contractorId === suggestionTarget.suggestedContractor.id &&
      after.dueDate,
    "applying a selected suggestion assigns the suggested contractor [repair-coordination 5.2]",
  );
} else {
  check(true, "no suggested contractor to apply (skipped)");
}
check(
  (
    await json("/api/coordinator/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defectIds: [], kind: "assign" }),
    })
  ).status === 400,
  "applying requires an explicit selection",
);

// Approval without and with a contractor.
const json2 = (method, payload) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const approvedOnly = await json(
  `/api/defects/${taskB.id}/approve`,
  json2("POST", { recommendation: "Edited: replace the board and repaint.", priority: 2 }),
);
check(
  approvedOnly.status === 200 &&
    approvedOnly.body.data.approvedAt &&
    approvedOnly.body.data.status === "awaiting_review" &&
    approvedOnly.body.data.recommendation.startsWith("Edited"),
  "approve without assigning keeps the task in review with edits [repair-coordination 3.1]",
);
const approvedAssigned = await json(
  `/api/defects/${taskA.id}/approve`,
  json2("POST", { contractorId, dueDate: "2026-12-10" }),
);
check(
  approvedAssigned.status === 200 &&
    approvedAssigned.body.data.status === "assigned" &&
    approvedAssigned.body.data.contractorId === contractorId,
  "approve and assign moves the task to Assigned [repair-coordination 3.2]",
);

const defectId = taskA.id;
check(
  (await patch(defectId, { status: "visually_verified" })).status === 409,
  "rejects illegal status transition [repair-coordination 2.2]",
);
check(
  (await patch(taskC.id, { status: "dismissed" })).status === 400,
  "dismissing requires a reason [repair-coordination 2.4]",
);
const dismissed = await patch(taskC.id, { status: "dismissed", reason: "Shadow, not a crack" });
check(
  dismissed.status === 200 && dismissed.body.data.notes.some((n) => n.text.includes("Shadow")),
  "reason is saved as a task note",
);
check(
  (await patch(taskC.id, { status: "awaiting_review" })).body.data?.status === "awaiting_review",
  "dismissed task can be reopened",
);

check(
  (await patch(defectId, { dueDate: "2026-12-12", priority: 1 })).status === 200,
  "inspector updates deadline and priority [repair-coordination 3.3]",
);
const note = await json(`/api/defects/${defectId}/notes`, json2("POST", { text: "Contractor on site Thursday." }));
check(
  note.status === 201 && note.body.data.text === "Contractor on site Thursday.",
  "notes can be added [repair-coordination 1.2]",
);
check(
  (await json(`/api/defects/${defectId}/notes`, json2("POST", { text: "" }))).status === 400,
  "empty notes are rejected",
);

const auditBeforeDraft = (await json("/api/audit")).body.data.length;
const draft = await json(`/api/defects/${defectId}/reminder`);
check(
  draft.status === 200 && draft.body.data.body.includes(taskA.title) && draft.body.data.to.includes("@"),
  "coordinator drafts a follow-up message",
);
check(
  (await json("/api/audit")).body.data.length === auditBeforeDraft,
  "drafting a message sends and records nothing [repair-coordination 5.1]",
);

check(
  (
    await json(`/api/defects/${defectId}/verifications`, {
      method: "POST",
      body: upload({ durationSec: 20 }, { frames: [2, 6] }),
    })
  ).status === 409,
  "cannot verify before a repair is submitted",
);
check((await patch(defectId, { status: "in_progress" })).status === 200, "moves to In progress");
check((await patch(defectId, { status: "repair_submitted" })).status === 200, "moves to Repair submitted");
check(
  (await patch(defectId, { status: "verification_pending" })).status === 409,
  "Verification pending is only set by an upload",
);

check(
  (
    await json(`/api/defects/${defectId}/verifications`, {
      method: "POST",
      body: upload({ durationSec: 20 }, { frames: [] }),
    })
  ).status === 400,
  "verification requires follow-up frames",
);
const vForm = upload({ durationSec: 20, source: "video" }, { frames: [2, 6, 10, 14] });
const verification = await json(`/api/defects/${defectId}/verifications`, { method: "POST", body: vForm });
const V = verification.body.data;
check(
  verification.status === 201 && ["visually_verified", "unresolved", "human_review_required"].includes(V.outcome),
  `video verification returns one of three outcomes (${V.outcome}) [repair-verification 3]`,
);
check(
  V.frames.length === 4 && V.before?.fileName === taskA.evidenceImage && V.sourceType === "video" && V.video,
  "original evidence and follow-up frames are saved with the result [repair-verification 1.6]",
);
check(
  V.provider === "demo" && /Demo mode/.test(V.reasoning) && V.limitations.some((l) => /Demo mode/.test(l)),
  "demo comparison is labeled as simulated [repair-verification 6]",
);
check(
  Array.isArray(V.observations) &&
    V.outcomeReasons.length > 0 &&
    typeof V.safetyCritical === "boolean" &&
    ["yes", "no", "unclear"].includes(V.sameLocation),
  "result includes observations, reasons, safety flag, and location consistency [repair-verification 2]",
);
const statusFor = {
  visually_verified: "visually_verified",
  unresolved: "unresolved",
  human_review_required: "requires_human_review",
};
check(
  (await json(`/api/defects/${defectId}`)).body.data.defect.status === statusFor[V.outcome],
  "task status follows the outcome [repair-verification 3.4]",
);
check(
  !(V.safetyCritical && V.outcome === "visually_verified"),
  "safety-critical repairs are never auto-verified [repair-verification 4.3]",
);

const override = await json(
  `/api/verifications/${V.id}/override`,
  json2("POST", { verdict: "verified", reason: "Confirmed on site", acknowledgeSafety: true }),
);
check(override.status === 200, "inspector can decide the outcome [repair-verification 4.2]");
check(
  (await json(`/api/defects/${defectId}`)).body.data.defect.status === "visually_verified",
  "inspector decision to verify sets Visually verified",
);

// Predictable Demo outcomes on seeded sample tasks [repair-verification 6].
const all = (await json("/api/defects?all=1")).body.data;
const crack = all.find((d) => d.title === "Hairline crack at drywall tape joint");
const wiring = all.find((d) => d.title === "Exposed wiring at receptacle with no cover plate");
const sampleForm = () => {
  const f = new FormData();
  f.set("source", "sample");
  return f;
};
const r1 = await json(`/api/defects/${crack.id}/verifications`, { method: "POST", body: sampleForm() });
check(
  r1.status === 201 &&
    r1.body.data.outcome === "visually_verified" &&
    r1.body.data.sourceType === "sample" &&
    r1.body.data.frames[0].fileName.startsWith("samples/after-"),
  "demo rule: minor repair with sample evidence → Visually verified",
);
const r2 = await json(`/api/defects/${wiring.id}/verifications`, { method: "POST", body: sampleForm() });
check(
  r2.body.data?.outcome === "unresolved" && r2.body.data.remainingDamage.length > 0,
  "demo rule: major repair, first attempt → Unresolved with remaining damage",
);
check((await patch(wiring.id, { status: "repair_submitted" })).status === 200, "unresolved repair can be resubmitted");
const r3 = await json(`/api/defects/${wiring.id}/verifications`, { method: "POST", body: sampleForm() });
check(
  r3.body.data?.outcome === "human_review_required" &&
    r3.body.data.requiresHumanApproval &&
    r3.body.data.safetyCritical,
  "demo rule: safety-critical repair that looks fixed → Human review required [repair-verification 4.3]",
);
check(
  (
    await json(
      `/api/verifications/${r3.body.data.id}/override`,
      json2("POST", { verdict: "verified", reason: "Electrician confirmed" }),
    )
  ).status === 400,
  "approving a safety-critical repair needs explicit acknowledgment [repair-verification 4.4]",
);
check(
  (
    await json(
      `/api/verifications/${r2.body.data.id}/override`,
      json2("POST", { verdict: "verified", reason: "old", acknowledgeSafety: true }),
    )
  ).status === 409,
  "only the latest verification can be decided",
);
const approved = await json(
  `/api/verifications/${r3.body.data.id}/override`,
  json2("POST", { verdict: "verified", reason: "Electrician confirmed", acknowledgeSafety: true }),
);
check(
  approved.status === 200 && (await json(`/api/defects/${wiring.id}`)).body.data.defect.status === "visually_verified",
  "human approval sets Visually verified",
);
check(
  (await patch(wiring.id, { priority: 1 })).status === 409 &&
    (await patch(wiring.id, { contractorId: contractors[1]?.id ?? contractorId })).status === 409,
  "a visually verified task is closed to edits [repair-coordination 3.3, QA-7]",
);

// Decisions after a verification are recorded on the verification, and a task that became
// safety-critical after it was verified still needs the acknowledgment [repair-verification 4.4–4.5, QA-1, QA-2].
const SAFETY_TITLE =
  /fire|firestop|rated|guardrail|handrail|fall|structural|beam|joist|load|electri|energi[sz]ed|conductor|junction|breaker|gas|egress|smoke|sprinkler/i;
let plain = null;
const reviewFirst = (d) => (["detected", "awaiting_review"].includes(d.status) ? 0 : 1);
for (const d of (await json("/api/defects")).body.data.sort((a, b) => reviewFirst(a) - reviewFirst(b))) {
  const safety =
    d.severity === "critical" ||
    ["exposed_wiring", "missing_materials"].includes(d.category) ||
    SAFETY_TITLE.test(d.title);
  if (safety || !["detected", "awaiting_review", "assigned", "in_progress"].includes(d.status)) continue;
  if ((await json(`/api/defects/${d.id}`)).body.data.verifications.length === 0) {
    plain = d;
    break;
  }
}
if (plain) {
  if (["detected", "awaiting_review"].includes(plain.status)) {
    await json(`/api/defects/${plain.id}/approve`, json2("POST", { contractorId }));
  }
  if ((await json(`/api/defects/${plain.id}`)).body.data.defect.status === "assigned") {
    await patch(plain.id, { status: "in_progress" });
  }
  await patch(plain.id, { status: "repair_submitted" });
  const one = new FormData();
  one.set("source", "images");
  one.append("frame:0", jpeg(9), "photo.jpg");
  const pv = await json(`/api/defects/${plain.id}/verifications`, { method: "POST", body: one });
  check(
    pv.status === 201 && pv.body.data.outcome === "human_review_required" && pv.body.data.safetyCritical === false,
    "one photo of a non-safety repair → Human review required",
  );
  check(
    (await patch(plain.id, { status: "visually_verified", reason: "Checked in person", acknowledgeSafety: true }))
      .status === 409,
    "a task with a verification is decided on that verification, not by a status edit [QA-2]",
  );
  check((await patch(plain.id, { severity: "critical" })).status === 200, "severity can be raised during review");
  check(
    (
      await json(
        `/api/verifications/${pv.body.data.id}/override`,
        json2("POST", { verdict: "verified", reason: "Checked in person" }),
      )
    ).status === 400,
    "a repair that became safety-critical after verification still needs acknowledgment [QA-1]",
  );
  const signed = await json(
    `/api/verifications/${pv.body.data.id}/override`,
    json2("POST", { verdict: "verified", reason: "Checked in person", acknowledgeSafety: true }),
  );
  const after = (await json(`/api/defects/${plain.id}`)).body.data;
  check(
    signed.status === 200 &&
      after.defect.status === "visually_verified" &&
      after.verifications[0].decisions.at(-1)?.acknowledgedSafety === true,
    "the acknowledged decision is recorded on the verification [repair-verification 4.5]",
  );
} else {
  check(false, "found a non-safety task without verifications for the decision checks");
}
// Manual verification of a safety-critical task also needs the acknowledgment.
const criticalTask = (await json("/api/defects")).body.data.find(
  (d) => d.status === "awaiting_review" && d.severity === "critical",
);
if (criticalTask) {
  await patch(criticalTask.id, { status: "requires_human_review" });
  check(
    (await patch(criticalTask.id, { status: "visually_verified", reason: "Checked in person" })).status === 400,
    "manual sign-off of a safety-critical task needs acknowledgment",
  );
  check(
    (
      await patch(criticalTask.id, {
        status: "visually_verified",
        reason: "Checked in person",
        acknowledgeSafety: true,
      })
    ).status === 200,
    "manual sign-off with acknowledgment succeeds",
  );
} else {
  check(true, "no critical task awaiting review for the manual sign-off check (skipped)");
}

// Photos: one image is insufficient evidence.
const photoTask = (await json("/api/defects")).body.data.find(
  (d) => d.status === "assigned" && !d.title.includes("guardrail"),
);
if (photoTask) {
  await patch(photoTask.id, { status: "repair_submitted" });
  const pf = new FormData();
  pf.set("source", "images");
  pf.append("frame:0", jpeg(3), "photo.jpg");
  const r4 = await json(`/api/defects/${photoTask.id}/verifications`, { method: "POST", body: pf });
  check(
    r4.status === 201 &&
      r4.body.data.sourceType === "images" &&
      r4.body.data.video === null &&
      r4.body.data.outcome === "human_review_required",
    "demo rule: a single photo → Human review required [repair-verification 1.2]",
  );
} else {
  check(false, "found an assigned task for the photo check");
}
check(
  (await json(`/api/defects/${taskB.id}/verifications`, { method: "POST", body: sampleForm() })).status === 409,
  "verification is refused for a task that has not been submitted",
);
const nonSample = (await json("/api/defects?status=repair_submitted")).body.data.find((d) => !d.inspection?.isSample);
if (nonSample)
  check(
    (await json(`/api/defects/${nonSample.id}/verifications`, { method: "POST", body: sampleForm() })).status === 400,
    "sample evidence is refused for real inspections",
  );

const vAudit = (await json("/api/audit")).body.data.filter((e) => e.action.startsWith("verification."));
check(
  vAudit.some(
    (e) =>
      e.action === "verification.completed" && /Visually verified|Unresolved|Human review required/.test(e.message),
  ) && vAudit.some((e) => e.action === "verification.approved"),
  "results and approvals are recorded in the journal [repair-verification 1.7]",
);

// Unassigning sends work back to review.
if (suggestionTarget) {
  const back = await patch(suggestionTarget.defectId, { contractorId: null });
  check(
    back.status === 200 && back.body.data.status === "awaiting_review",
    "removing the contractor returns the task to review [punch-list-coordination 5.4]",
  );
}

// Human review decision needs a reason.
// A task in human review without a verification (for example a low-confidence finding).
let human = null;
for (const d of (await json("/api/defects?status=requires_human_review")).body.data) {
  if ([taskA.id, taskB.id, taskC.id].includes(d.id)) continue;
  if ((await json(`/api/defects/${d.id}`)).body.data.verifications.length === 0) {
    human = d;
    break;
  }
}
if (human) {
  check(
    (await patch(human.id, { status: "visually_verified" })).status === 400,
    "human-review decisions require a reason",
  );
  check(
    (await patch(human.id, { status: "visually_verified", reason: "Checked in person", acknowledgeSafety: true }))
      .status === 200,
    "inspector can visually verify a task that requires human review",
  );
}

// ---------- Living inspection record [audit-journal-history] ----------
const sha = (b) => createHash("sha256").update(b).digest("hex");
// Immutable verification history: decisions are appended, the original result stays.
const vAfter = (await json(`/api/defects/${defectId}`)).body.data.verifications.find((x) => x.id === V.id);
check(
  vAfter.outcome === V.outcome &&
    vAfter.verdict === V.verdict &&
    vAfter.decisions.length === 1 &&
    vAfter.decisions[0].outcome === "visually_verified",
  "a decision is appended; the original verification result is not overwritten [audit-journal-history 3.1]",
);
check(
  (
    await json(
      `/api/verifications/${V.id}/override`,
      json2("POST", { verdict: "not_fixed", reason: "Second look: gap at the top edge" }),
    )
  ).status === 200,
  "a second decision can be recorded",
);
check(
  (await json(`/api/defects/${defectId}`)).body.data.defect.status === "unresolved",
  "deciding not fixed marks the task Unresolved",
);
check(
  (
    await json(
      `/api/verifications/${V.id}/override`,
      json2("POST", { verdict: "verified", reason: "Gap sealed, rechecked", acknowledgeSafety: true }),
    )
  ).status === 200,
  "and a third",
);
const vHist = (await json(`/api/defects/${defectId}`)).body.data.verifications.find((x) => x.id === V.id);
check(
  vHist.decisions.length === 3 &&
    vHist.outcome === V.outcome &&
    vHist.reasoning === V.reasoning &&
    vHist.decisions.map((d) => d.verdict).join() === "verified,not_fixed,verified",
  "every decision is kept in order next to the original result",
);

// Re-analysis supersedes instead of deleting.
const insp2 = (
  await json("/api/inspections", {
    method: "POST",
    body: upload(
      { title: "Smoke re-analysis", projectId, location: "Level 2", durationSec: 60 },
      { frames: [3, 9, 17, 26, 35, 44, 52] },
    ),
  })
).body.data;
await json(`/api/inspections/${insp2.id}/analyze`, { method: "POST" });
const firstRun = (await json(`/api/inspections/${insp2.id}`)).body.data.defects;
const rerun = await json(`/api/inspections/${insp2.id}/analyze`, { method: "POST" });
const afterRerun = (await json(`/api/inspections/${insp2.id}`)).body.data;
check(
  rerun.status === 200 && afterRerun.inspection.analyses.length === 2,
  "each analysis run is kept on the inspection [audit-journal-history 4.2]",
);
check(
  firstRun.every((d) => afterRerun.defects.some((x) => x.id === d.id && x.supersededAt && x.status === "dismissed")),
  "re-analysis keeps earlier findings and marks them superseded [audit-journal-history 4.3]",
);
check(
  (await json(`/api/audit?inspectionId=${insp2.id}&kind=processing`)).body.data.filter(
    (e) => e.action === "task.superseded",
  ).length === firstRun.length,
  "each superseded task is journaled",
);

// Final inspection status: close every current task, then reopen one.
const current = afterRerun.defects.filter((d) => !d.supersededAt);
for (const d of current) await patch(d.id, { status: "dismissed", reason: "Not a defect on review" });
const closed = (await json(`/api/audit?inspectionId=${insp2.id}&kind=final_status`)).body.data;
check(
  closed.some((e) => e.action === "inspection.closed" && /Final inspection status/.test(e.message)),
  "closing every task records the final inspection status [audit-journal-history 5.2]",
);
await patch(current[0].id, { status: "awaiting_review" });
check(
  (await json(`/api/audit?inspectionId=${insp2.id}&kind=final_status`)).body.data.some(
    (e) => e.action === "inspection.reopened",
  ),
  "reopening a task records that the inspection reopened",
);

// Hash chain, recomputed here independently of the server.
const journal = (await json("/api/audit?order=asc&limit=5000")).body.data;
const canonical = (e) =>
  JSON.stringify([
    e.seq,
    e.id,
    e.at,
    e.actor,
    e.action,
    e.kind,
    e.entityType,
    e.entityId,
    e.projectId,
    e.inspectionId,
    e.defectId,
    e.contractorId,
    e.message,
    e.media.map((m) => [m.fileName, m.label, m.sha256 ?? null]),
  ]);
let prevHash = "0".repeat(64);
let chainOk = true;
for (let i = 0; i < journal.length; i++) {
  const e = journal[i];
  if (e.seq !== i + 1 || e.prevHash !== prevHash || sha(prevHash + canonical(e)) !== e.hash) {
    chainOk = false;
    console.log(`  chain broken at #${i + 1} ${e.action}`);
    break;
  }
  prevHash = e.hash;
}
check(
  chainOk && journal.length > 50,
  `journal hash chain verifies independently (${journal.length} events) [audit-journal-history 2.3]`,
);
const integrity = (await json("/api/journal/integrity")).body.data;
check(
  integrity.ok && integrity.count === journal.length && integrity.headHash === prevHash,
  "integrity endpoint agrees with the independent check [audit-journal-history 2.4]",
);

// Every event is linked and categorized; the project record covers every requested event type.
const projectEvents = (await json(`/api/audit?projectId=${projectId}&limit=5000`)).body.data;
check(
  projectEvents.length > 0 && projectEvents.every((e) => e.projectId === projectId),
  "project filter returns only that project's events [audit-journal-history 6.2]",
);
const kinds = new Set(projectEvents.map((e) => e.kind));
const wanted = [
  "video_upload",
  "processing",
  "defect_detected",
  "evidence",
  "ai_recommendation",
  "human_approval",
  "assignment",
  "contractor_update",
  "follow_up_upload",
  "verification_result",
  "unresolved",
  "final_status",
];
check(
  wanted.every((k) => kinds.has(k)),
  `project record covers every event type (missing: ${wanted.filter((k) => !kinds.has(k)).join(", ") || "none"}) [audit-journal-history 1.1]`,
);
const evidenceEvent = projectEvents.find((e) => e.kind === "evidence" && e.defectId === defects[0].id);
const frameRef = created.body.data.frames.find((f) => f.fileName === defects[0].evidenceImage);
check(
  evidenceEvent?.media[0]?.fileName === defects[0].evidenceImage &&
    evidenceEvent.media[0].sha256 === frameRef.sha256 &&
    frameRef.sha256 ===
      sha(new Uint8Array(await (await fetch(`${BASE}/api/media/${frameRef.fileName}`)).arrayBuffer())),
  "original evidence is journaled with the frame's SHA-256, which matches the stored file [audit-journal-history 1.4]",
);
check(
  (await json(`/api/audit?defectId=${defectId}&limit=5000`)).body.data.every((e) => e.defectId === defectId),
  "defect filter",
);
check(
  (await json(`/api/audit?contractorId=${contractorId}&limit=5000`)).body.data.every(
    (e) => e.contractorId === contractorId,
  ),
  "contractor filter",
);
check(
  (await json("/api/audit?kind=verification_result&limit=5000")).body.data.every(
    (e) => e.kind === "verification_result",
  ),
  "event type filter",
);
check(
  (await json(`/api/audit?status=visually_verified&limit=5000`)).body.data.every((e) => e.defectId),
  "status filter returns only task events",
);
check(
  (await json("/api/audit?from=2999-01-01")).body.data.length === 0 &&
    (await json("/api/audit?from=2000-01-01&to=2999-12-31&limit=5000")).body.data.length === journal.length,
  "date range filter",
);
check(
  (await json("/api/audit?q=guardrail&limit=5000")).body.data.every(
    (e) => /guardrail/i.test(e.message) || /guardrail/i.test(e.actor),
  ),
  "text search",
);

// PDF reports.
const rep = await fetch(`${BASE}/api/projects/${projectId}/report`, { method: "POST" });
const pdf = new Uint8Array(await rep.arrayBuffer());
const pdfText = Buffer.from(pdf).toString("latin1");
check(
  rep.status === 200 &&
    rep.headers.get("content-type") === "application/pdf" &&
    pdfText.startsWith("%PDF-") &&
    pdfText.trimEnd().endsWith("%%EOF") &&
    pdf.length > 5000,
  `project PDF report downloads (${Math.round(pdf.length / 1024)} KB) [audit-journal-history 7.1]`,
);
check(rep.headers.get("x-report-sha256") === sha(pdf), "report SHA-256 header matches the file");
const repEvent = (await json(`/api/audit?projectId=${projectId}&kind=report`)).body.data[0];
check(
  repEvent?.action === "report.generated" &&
    repEvent.message.includes(sha(pdf)) &&
    repEvent.message.includes(rep.headers.get("x-report-id")),
  "report generation and its SHA-256 are journaled [audit-journal-history 7.4]",
);
const irep = await fetch(`${BASE}/api/inspections/${inspectionId}/report`, { method: "POST" });
check(
  irep.status === 200 &&
    Buffer.from(await irep.arrayBuffer())
      .toString("latin1")
      .startsWith("%PDF-"),
  "inspection PDF report downloads",
);
check((await fetch(`${BASE}/api/projects/${projectId}/report`)).status === 405, "reports are not generated by GET");
check(
  (await fetch(`${BASE}/api/projects/00000000-0000-4000-8000-000000000000/report`, { method: "POST" })).status === 404,
  "unknown project report is 404",
);
const csvJ = await fetch(`${BASE}/api/journal/export?projectId=${projectId}`);
check(
  csvJ.status === 200 && (await csvJ.text()).startsWith("Seq,Time (UTC),Category,Action,Actor"),
  "journal CSV export with hashes",
);

const audit = await json("/api/audit");
const actions = new Set(audit.body.data.map((e) => e.action));
for (const a of [
  "inspection.uploaded",
  "inspection.analyzed",
  "defect.detected",
  "evidence.recorded",
  "task.created",
  "task.approved",
  "task.note_added",
  "coordinator.suggestion_applied",
  "defect.updated",
  "verification.started",
  "verification.completed",
  "verification.approved",
  "verification.overridden",
  "defect.unresolved",
  "task.superseded",
  "inspection.closed",
  "report.generated",
]) {
  check(actions.has(a), `audit journal records ${a} [audit-journal-history 1.1]`);
}

const settings = await json("/api/settings");
const settingsText = JSON.stringify(settings.body);
check(
  settings.status === 200 &&
    settings.body.data.provider.active === "demo" &&
    settings.body.data.provider.isRealAI === false &&
    "apiKeyConfigured" in settings.body.data.provider &&
    !/apiKey"\s*:\s*"/.test(settingsText) &&
    !/sk-|AIza/.test(settingsText),
  "settings report Demo mode and never expose keys [security-privacy-testing 1.2]",
);

const fileName = created.body.data.video.fileName;
const ranged = await fetch(`${BASE}/api/media/${fileName}`, { headers: { Range: "bytes=0-1023" } });
check(
  ranged.status === 206 && ranged.headers.get("content-range")?.startsWith("bytes 0-1023/"),
  "media supports range requests [defect-detection-evidence 4.3]",
);
check(
  (await fetch(`${BASE}/api/media/..%2Fdb.json`)).status === 404,
  "media blocks path traversal [security-privacy-testing 3.2]",
);

const csv = await fetch(`${BASE}/api/punch-list/export?category=${defects[0].category}`);
const csvText = await csv.text();
check(
  csv.status === 200 &&
    csvText.startsWith("ID,Project ID,Project,Inspection ID,Title,Category") &&
    csvText.includes("/api/media/"),
  "punch list CSV export with evidence and category filter [punch-list-coordination 2.1]",
);

for (const page of [
  "/",
  "/inspections",
  `/inspections/${inspectionId}`,
  "/defects",
  "/defects?all=1",
  `/defects?category=${defects[0].category}`,
  `/defects/${defectId}`,
  "/punch-list",
  "/punch-list?sort=due",
  "/punch-list?status=requires_human_review",
  "/coordinator",
  "/contractors",
  "/verification",
  `/verification?defect=${defectId}`,
  "/audit",
  "/audit?kind=human_approval",
  `/audit?projectId=${projectId}&order=asc`,
  "/audit?from=2000-01-01&to=2999-12-31&q=crack",
  `/audit?contractorId=${contractorId}`,
  "/projects",
  `/projects/${projectId}`,
  `/projects/${projectId}?kind=verification_result`,
  "/settings",
  "/does-not-exist",
]) {
  const res = await fetch(BASE + page);
  const expected = page === "/does-not-exist" ? 404 : 200;
  check(res.status === expected, `page ${page} returns ${expected}`);
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
