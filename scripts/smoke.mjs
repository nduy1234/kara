// End-to-end smoke test against a running server using the Demo AI provider.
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

function videoForm(extra = {}, type = "video/mp4", name = "walkthrough.mp4") {
  const form = new FormData();
  form.set("video", new Blob([new Uint8Array(64 * 1024).fill(7)], { type }), name);
  for (const [k, v] of Object.entries(extra)) form.set(k, String(v));
  return form;
}

const projects = await json("/api/projects");
check(projects.status === 200 && projects.body.data.length > 0, "seeded projects available");
const projectId = projects.body.data[0].id;

const badUpload = await json("/api/inspections", { method: "POST", body: videoForm({ title: "Bad", projectId }, "text/plain", "notes.txt") });
check(badUpload.status === 400, "rejects non-video upload [video-inspection-workflow 1.3]");

const created = await json("/api/inspections", {
  method: "POST",
  body: videoForm({ title: "Smoke walkthrough", projectId, location: "Level 1", durationSec: 90 }),
});
check(created.status === 201 && created.body.data.status === "uploaded", "uploads inspection video [video-inspection-workflow 1.1]");
const inspectionId = created.body.data.id;

const analyzed = await json(`/api/inspections/${inspectionId}/analyze`, { method: "POST" });
check(analyzed.status === 200 && analyzed.body.data.status === "completed", "AI analysis completes [video-inspection-workflow 2.5]");

const detail = await json(`/api/inspections/${inspectionId}`);
const defects = detail.body.data.defects;
check(defects.length >= 3 && defects.every((d) => d.timestampSec >= 0 && d.timestampSec <= 90), "defects stored with timestamps [defect-detection-evidence 1.1]");

const contractors = await json("/api/contractors");
const contractorId = contractors.body.data[0].id;
const defectId = defects[0].id;

const illegal = await patch(defectId, { status: "ready_for_verification" });
check(illegal.status === 409, "rejects illegal status transition [punch-list-coordination 3.2]");

const assigned = await patch(defectId, { contractorId, dueDate: "2026-12-10" });
check(assigned.status === 200 && assigned.body.data.status === "assigned", "assignment moves defect to assigned [punch-list-coordination 5.1]");
check((await patch(defectId, { status: "in_progress" })).status === 200, "moves to in progress");
check((await patch(defectId, { status: "ready_for_verification" })).status === 200, "moves to ready for verification");

const verification = await json(`/api/defects/${defectId}/verifications`, { method: "POST", body: videoForm({ durationSec: 20 }) });
check(verification.status === 201 && ["verified", "not_fixed", "inconclusive"].includes(verification.body.data.verdict), "AI verification returns a verdict [repair-verification 2.2]");

const override = await json(`/api/verifications/${verification.body.data.id}/override`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ verdict: "verified", reason: "Confirmed on site" }),
});
check(override.status === 200, "inspector can override verdict [repair-verification 4.2]");
const after = await json(`/api/defects/${defectId}`);
check(after.body.data.defect.status === "verified", "override to verified closes the defect");

const audit = await json("/api/audit");
const actions = new Set(audit.body.data.map((e) => e.action));
for (const a of ["inspection.uploaded", "inspection.analyzed", "defect.updated", "verification.completed", "verification.overridden"]) {
  check(actions.has(a), `audit journal records ${a} [audit-journal-history 1.1]`);
}

const settings = await json("/api/settings");
check(settings.status === 200 && !JSON.stringify(settings.body).includes("apiKey\":\"") && "apiKeyConfigured" in settings.body.data.provider, "settings never expose the API key [security-privacy-testing 1.2]");

const fileName = created.body.data.video.fileName;
const ranged = await fetch(`${BASE}/api/media/${fileName}`, { headers: { Range: "bytes=0-1023" } });
check(ranged.status === 206 && ranged.headers.get("content-range")?.startsWith("bytes 0-1023/"), "media supports range requests [defect-detection-evidence 4.3]");
check((await fetch(`${BASE}/api/media/..%2Fdb.json`)).status === 404, "media blocks path traversal [security-privacy-testing 3.2]");

const csv = await fetch(`${BASE}/api/punch-list/export`);
check(csv.status === 200 && (await csv.text()).startsWith("ID,Project,Title"), "punch list CSV export [punch-list-coordination 2.1]");

for (const page of ["/", "/inspections", `/inspections/${inspectionId}`, "/defects", `/defects/${defectId}`, "/punch-list", "/contractors", "/verification", "/audit", "/settings"]) {
  const res = await fetch(BASE + page);
  check(res.status === 200, `page ${page} renders`);
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
