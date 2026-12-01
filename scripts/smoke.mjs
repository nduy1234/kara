// End-to-end smoke test against a running server in Demo mode (no AI credentials).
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
  json(`/api/defects/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

const jpeg = (n) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(256).fill(n % 255)])], { type: "image/jpeg" });

/** Multipart body with a (fake) video and `frame:<ms>` JPEG fields, as the browser sends. */
function upload(extra = {}, { type = "video/mp4", name = "walkthrough.mp4", frames = [2, 8, 15, 23, 31, 40, 52, 61, 75, 84] } = {}) {
  const form = new FormData();
  form.set("video", new Blob([new Uint8Array(64 * 1024).fill(7)], { type }), name);
  for (const [k, v] of Object.entries(extra)) form.set(k, String(v));
  for (const t of frames) form.append(`frame:${Math.round(t * 1000)}`, jpeg(t), `f${t}.jpg`);
  return form;
}

const CATEGORIES = ["wall_crack", "water_damage", "exposed_wiring", "missing_materials", "installation_issue", "damaged_surface", "incomplete_finishing"];

const projects = await json("/api/projects");
check(projects.status === 200 && projects.body.data.length > 0, "seeded projects available");
const projectId = projects.body.data[0].id;

// Seeded sample data is labeled and uses the engine categories.
const seeded = (await json("/api/defects?all=1")).body.data;
check(seeded.length >= 7 && seeded.every((d) => CATEGORIES.includes(d.category)), "seeded defects use engine categories [defect-detection-evidence 1.2]");
check(seeded.every((d) => d.evidenceImage?.startsWith("samples/")), "seeded defects carry sample illustrations");
const sampleImg = await fetch(`${BASE}/${seeded[0].evidenceImage}`);
check(sampleImg.status === 200 && (sampleImg.headers.get("content-type") ?? "").includes("svg"), "sample illustration is served");

// Upload validation [video-inspection-workflow 1].
check((await json("/api/inspections", { method: "POST", body: upload({ title: "Bad", projectId }, { type: "text/plain", name: "notes.txt" }) })).status === 400, "rejects non-video upload [video-inspection-workflow 1.3]");
check((await json("/api/inspections", { method: "POST", body: upload({ title: "No frames", projectId, durationSec: 90 }, { frames: [] }) })).status === 400, "rejects upload without extracted frames [video-inspection-workflow 6]");
const badFrame = upload({ title: "Bad frame", projectId, durationSec: 90 }, { frames: [] });
badFrame.append("frame:1000", new Blob([new Uint8Array(64).fill(1)], { type: "image/jpeg" }), "x.jpg");
check((await json("/api/inspections", { method: "POST", body: badFrame })).status === 400, "rejects non-JPEG frame [security-privacy-testing 3.4]");
check((await json("/api/inspections", { method: "POST", body: upload({ title: "Late frame", projectId, durationSec: 10 }, { frames: [2, 30] }) })).status === 400, "rejects frame past end of video");
check((await json("/api/inspections", { method: "POST", body: upload({ title: "Too many", projectId, durationSec: 90 }, { frames: Array.from({ length: 30 }, (_, i) => i + 1) }) })).status === 400, "rejects more than 24 frames");

const created = await json("/api/inspections", { method: "POST", body: upload({ title: "Smoke walkthrough", projectId, location: "Level 1", durationSec: 90 }) });
check(created.status === 201 && created.body.data.status === "uploaded", "uploads inspection video [video-inspection-workflow 1.1]");
check(created.body.data.frames?.length === 10 && created.body.data.frames.every((f, i, a) => i === 0 || f.timestampSec > a[i - 1].timestampSec), "stores frames sorted by timestamp");
const inspectionId = created.body.data.id;

const analyzed = await json(`/api/inspections/${inspectionId}/analyze`, { method: "POST" });
check(analyzed.status === 200 && analyzed.body.data.status === "completed", "analysis completes [video-inspection-workflow 2.5]");
check(analyzed.body.data.provider === "demo" && /Demo mode/.test(analyzed.body.data.summary) && /No AI analysis/.test(analyzed.body.data.summary), "demo results are labeled as simulated [video-inspection-workflow 5.5]");

const detail = await json(`/api/inspections/${inspectionId}`);
const defects = detail.body.data.defects;
const frameNames = new Set(created.body.data.frames.map((f) => f.fileName));
const frameTimes = new Set(created.body.data.frames.map((f) => f.timestampSec));
check(defects.length >= 3, "analysis produced findings");
check(
  defects.every((d) =>
    d.id && d.projectId === projectId && d.inspectionId === inspectionId && CATEGORIES.includes(d.category) && d.description &&
    ["critical", "major", "minor"].includes(d.severity) && d.confidence >= 0 && d.confidence <= 1 &&
    frameTimes.has(d.timestampSec) && frameNames.has(d.evidenceImage) && d.recommendation && d.status === "open" && d.detectedAt),
  "every finding has all required fields, evidence frame, and frame timestamp [defect-detection-evidence 1.1]",
);
const frameImg = await fetch(`${BASE}/api/media/${defects[0].evidenceImage}`);
check(frameImg.status === 200 && frameImg.headers.get("content-type") === "image/jpeg", "evidence frame is served as JPEG");

const audit0 = (await json(`/api/audit?entityId=${inspectionId}`)).body.data;
check(audit0.some((e) => e.action === "inspection.analyzed" && e.actor === "Demo mode" && /simulated/.test(e.message)), "audit labels demo analysis as simulated");

const contractors = await json("/api/contractors");
const contractorId = contractors.body.data[0].id;
const defectId = defects[0].id;

check((await patch(defectId, { status: "ready_for_verification" })).status === 409, "rejects illegal status transition [punch-list-coordination 3.2]");
const assigned = await patch(defectId, { contractorId, dueDate: "2026-12-10" });
check(assigned.status === 200 && assigned.body.data.status === "assigned", "assignment moves defect to assigned [punch-list-coordination 5.1]");
check((await patch(defectId, { status: "in_progress" })).status === 200, "moves to in progress");
check((await patch(defectId, { status: "ready_for_verification" })).status === 200, "moves to ready for verification");

check((await json(`/api/defects/${defectId}/verifications`, { method: "POST", body: upload({ durationSec: 20 }, { frames: [] }) })).status === 400, "verification requires follow-up frames");
const verification = await json(`/api/defects/${defectId}/verifications`, { method: "POST", body: upload({ durationSec: 20 }, { frames: [2, 6, 10, 14] }) });
check(verification.status === 201 && ["verified", "not_fixed", "inconclusive"].includes(verification.body.data.verdict), "verification returns a verdict [repair-verification 2.2]");
check(verification.body.data.frames?.length === 4 && verification.body.data.provider === "demo" && /Demo mode/.test(verification.body.data.reasoning), "demo verdict stores frames and is labeled");

const override = await json(`/api/verifications/${verification.body.data.id}/override`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ verdict: "verified", reason: "Confirmed on site" }),
});
check(override.status === 200, "inspector can override verdict [repair-verification 4.2]");
check((await json(`/api/defects/${defectId}`)).body.data.defect.status === "verified", "override to verified closes the defect");

const audit = await json("/api/audit");
const actions = new Set(audit.body.data.map((e) => e.action));
for (const a of ["inspection.uploaded", "inspection.analyzed", "defect.updated", "verification.completed", "verification.overridden"]) {
  check(actions.has(a), `audit journal records ${a} [audit-journal-history 1.1]`);
}

const settings = await json("/api/settings");
const settingsText = JSON.stringify(settings.body);
check(
  settings.status === 200 && settings.body.data.provider.active === "demo" && settings.body.data.provider.isRealAI === false &&
    "apiKeyConfigured" in settings.body.data.provider && !/apiKey"\s*:\s*"/.test(settingsText) && !/sk-|AIza/.test(settingsText),
  "settings report Demo mode and never expose keys [security-privacy-testing 1.2]",
);

const fileName = created.body.data.video.fileName;
const ranged = await fetch(`${BASE}/api/media/${fileName}`, { headers: { Range: "bytes=0-1023" } });
check(ranged.status === 206 && ranged.headers.get("content-range")?.startsWith("bytes 0-1023/"), "media supports range requests [defect-detection-evidence 4.3]");
check((await fetch(`${BASE}/api/media/..%2Fdb.json`)).status === 404, "media blocks path traversal [security-privacy-testing 3.2]");

const csv = await fetch(`${BASE}/api/punch-list/export?category=${defects[0].category}`);
const csvText = await csv.text();
check(csv.status === 200 && csvText.startsWith("ID,Project ID,Project,Inspection ID,Title,Category") && csvText.includes("/api/media/"), "punch list CSV export with evidence and category filter [punch-list-coordination 2.1]");

for (const page of ["/", "/inspections", `/inspections/${inspectionId}`, "/defects", "/defects?all=1", `/defects?category=${defects[0].category}`, `/defects/${defectId}`, "/punch-list", "/punch-list?sort=due", "/contractors", "/verification", `/verification?defect=${defectId}`, "/audit", "/audit?type=defect", "/settings", "/does-not-exist"]) {
  const res = await fetch(BASE + page);
  const expected = page === "/does-not-exist" ? 404 : 200;
  check(res.status === expected, `page ${page} returns ${expected}`);
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
