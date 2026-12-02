// Visual check: drives a real browser through the app with real video files and
// saves screenshots. Fails on uncaught page errors.
// Usage: BASE_URL=http://localhost:3000 WALKTHROUGH=walk.webm FOLLOWUP=follow.webm node scripts/screenshots.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT_DIR ?? "screenshots";
await mkdir(OUT, { recursive: true });

async function api(path, init) {
  const res = await fetch(BASE + path, init);
  const body = await res.json();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
  return body.data;
}
const patch = (id, payload) =>
  api(`/api/defects/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

const browser = await chromium.launch();
const errors = [];
const log = [];

/** Report the deepest elements that stick out past the viewport. */
async function checkOverflow(page, label) {
  const result = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - vw;
    if (over <= 1) return null;
    const offenders = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) continue;
      // Skip elements clipped by a scrolling or hidden-overflow ancestor.
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if ((ox === "auto" || ox === "hidden" || ox === "scroll") && a.getBoundingClientRect().right <= vw + 1) {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      const kids = [...el.children].some((c) => c.getBoundingClientRect().right > vw + 1);
      if (!kids)
        offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 90)} right=${Math.round(r.right)}`);
    }
    return { over, offenders: offenders.slice(0, 5) };
  });
  if (result)
    errors.push(`${label} scrolls horizontally by ${result.over}px:\n      ${result.offenders.join("\n      ")}`);
}

async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && log.push(`${page.url()}: ${m.text()}`));
  return page;
}

const desktop = await newPage({ width: 1440, height: 900 });

// Upload through the real UI: frames are extracted in Chromium, then analyzed.
await desktop.goto(`${BASE}/inspections`, { waitUntil: "networkidle" });
await desktop.locator("#video").setInputFiles(process.env.WALKTHROUGH ?? "walk.webm");
await desktop.getByText(/representative frames ready for analysis/).waitFor({ timeout: 60000 });
await desktop.screenshot({ path: `${OUT}/03a-frames-extracted.png`, fullPage: true });
await desktop.locator("#title").fill("Level 4 framing and MEP walkthrough");
await desktop.locator("#location").fill("Level 4, Units 401–404");
await desktop.getByRole("button", { name: /Upload and (run demo inspection|inspect)/ }).click();
await desktop.waitForURL(/\/inspections\/[0-9a-f-]{36}$/, { timeout: 120000 });
const inspectionId = desktop.url().split("/").pop();
const { inspection, defects } = await api(`/api/inspections/${inspectionId}`);
console.log(`frames extracted in browser: ${inspection.frames.length}; findings: ${defects.length}`);
if (inspection.frames.length < 12) errors.push(`Only ${inspection.frames.length} frames were extracted`);
if (!defects.length || defects.some((d) => !d.evidenceImage)) errors.push("Some findings have no evidence image");

// Move tasks through the workflow so every screen has content.
const [contractor] = await api("/api/contractors");
const [d0, d1, d2, d3] = defects;
for (const d of [d0, d1].filter(Boolean)) {
  await patch(d.id, {
    contractorId: contractor.id,
    dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
  });
  await patch(d.id, { status: "in_progress" });
  await patch(d.id, { status: "repair_submitted" });
}

// Approve an AI-generated task through the UI.
if (d2) {
  await desktop.goto(`${BASE}/defects/${d2.id}`, { waitUntil: "networkidle" });
  await desktop.screenshot({ path: `${OUT}/04b-task-review.png`, fullPage: true });
  const select = desktop.locator("#review-contractor");
  if (!(await select.inputValue())) await select.selectOption({ index: 1 });
  await desktop.getByRole("button", { name: "Approve and assign" }).click();
  await desktop.getByText(/Approved and assigned to/).waitFor({ timeout: 15000 });
  const after = (await api(`/api/defects/${d2.id}`)).defect;
  if (after.status !== "assigned" || !after.approvedAt) errors.push(`UI approval left the task as ${after.status}`);
}

// Apply a coordinator suggestion through select → review → confirm.
await desktop.goto(`${BASE}/coordinator`, { waitUntil: "networkidle" });
await desktop.screenshot({ path: `${OUT}/13-coordinator.png`, fullPage: true });
const firstSuggestion = desktop.locator('input[id^="sel-assign-"]').first();
if (await firstSuggestion.count()) {
  const id = (await firstSuggestion.getAttribute("id")).replace("sel-assign-", "");
  await firstSuggestion.check();
  await desktop.getByRole("button", { name: /Review 1 selected/ }).click();
  await desktop.getByRole("alertdialog", { name: "Confirm suggestions" }).waitFor();
  await desktop.screenshot({ path: `${OUT}/14-coordinator-confirm.png` });
  const before = (await api(`/api/defects/${id}`)).defect.status;
  if (before === "assigned") errors.push("Suggestion was applied before confirmation");
  await desktop.getByRole("button", { name: "Approve and assign selected" }).click();
  await desktop.getByText(/Applied 1 suggestion/).waitFor({ timeout: 15000 });
  if ((await api(`/api/defects/${id}`)).defect.status !== "assigned")
    errors.push("Confirmed suggestion did not assign the task");
} else {
  errors.push("Coordinator showed no suggested assignments");
}

// Verify d0 with a follow-up video through the UI.
const postVerification = (page) =>
  page.waitForResponse((r) => /\/verifications$/.test(r.url()) && r.request().method() === "POST", { timeout: 120000 });
await desktop.goto(`${BASE}/verification?defect=${d0.id}`, { waitUntil: "networkidle" });
await desktop.locator(`#follow-up-${d0.id}`).setInputFiles(process.env.FOLLOWUP ?? "follow.webm");
await desktop.getByRole("button", { name: /Run demo verification|Compare and verify/ }).click({ timeout: 60000 });
let res = await postVerification(desktop);
if (res.status() !== 201) errors.push(`Video verification returned ${res.status()}`);
await desktop.waitForLoadState("networkidle");
const v = (await api(`/api/defects/${d0.id}`)).verifications[0];
console.log(`follow-up frames extracted in browser: ${v?.frames.length ?? 0}; outcome: ${v?.outcome}`);
if (!v || v.frames.length < 2) errors.push("Follow-up verification did not store frames");
await desktop.goto(`${BASE}/verification?defect=${d0.id}`, { waitUntil: "networkidle" });
await desktop.screenshot({ path: `${OUT}/08-verification-result.png`, fullPage: true });
await desktop.getByRole("tab", { name: "Slider" }).click();
await desktop.screenshot({ path: `${OUT}/08b-verification-slider.png` });
await desktop.getByRole("tab", { name: "Highlight changes" }).click();
await desktop
  .getByText(/% of the image changed/)
  .waitFor({ timeout: 15000 })
  .catch(() => errors.push("Change heatmap did not compute"));
await desktop.screenshot({ path: `${OUT}/08c-verification-changes.png` });

// Verify d1 with photos through the UI.
if (d1) {
  await desktop.goto(`${BASE}/verification?defect=${d1.id}`, { waitUntil: "networkidle" });
  await desktop.getByRole("tab", { name: "Photos" }).click();
  await desktop.locator(`#follow-up-${d1.id}`).setInputFiles(["photo1.png", "photo2.png"]);
  await desktop.getByText(/2 follow-up images/).waitFor({ timeout: 15000 });
  await desktop.getByRole("button", { name: /Run demo verification|Compare and verify/ }).click();
  res = await postVerification(desktop);
  if (res.status() !== 201) errors.push(`Photo verification returned ${res.status()}`);
  const pv = (await api(`/api/defects/${d1.id}`)).verifications[0];
  if (!pv || pv.sourceType !== "images" || pv.frames.length !== 2)
    errors.push("Photo verification did not store 2 images");
}

// Seeded sample evidence on a sample task (Demo mode).
const sampleTask = (await api("/api/defects")).find(
  (d) => d.title === "Hairline crack at drywall tape joint" && d.status === "repair_submitted",
);
if (sampleTask) {
  await desktop.goto(`${BASE}/verification?defect=${sampleTask.id}`, { waitUntil: "networkidle" });
  await desktop.getByRole("button", { name: "Use seeded sample evidence" }).click();
  res = await postVerification(desktop);
  if (res.status() !== 201) errors.push(`Sample verification returned ${res.status()}`);
  await desktop.goto(`${BASE}/verification?defect=${sampleTask.id}`, { waitUntil: "networkidle" });
  await desktop.screenshot({ path: `${OUT}/08d-verification-sample.png`, fullPage: true });
}

// Project record and PDF report through the UI.
const [proj] = await api("/api/projects");
await desktop.goto(`${BASE}/projects/${proj.id}`, { waitUntil: "networkidle" });
const downloadPromise = desktop.waitForEvent("download", { timeout: 60000 });
await desktop.getByRole("button", { name: "Download project report (PDF)" }).click();
const download = await downloadPromise;
await download.saveAs(`${OUT}/project-report.pdf`);
console.log(`project report downloaded: ${download.suggestedFilename()}`);
if (!download.suggestedFilename().endsWith(".pdf")) errors.push("Report download is not a PDF");
const journalCheck = await api("/api/journal/integrity");
if (!journalCheck.ok) errors.push(`Journal integrity failed: ${journalCheck.reason}`);

const shots = [
  ["01-dashboard", "/"],
  ["02-inspection-workspace", `/inspections/${inspection.id}`],
  ["03-inspections", "/inspections"],
  ["03b-demo-settings", "/settings"],
  ["04-defect-details", `/defects/${d0.id}`],
  ["04c-task-assigned", `/defects/${d2 ? d2.id : d0.id}`],
  ["05-evidence-gallery", "/defects"],
  ["06-punch-list", "/punch-list"],
  ["07-verification-workspace", `/verification?defect=${d1 ? d1.id : d0.id}`],
  ["09-audit-journal", "/audit"],
  ["09b-journal-project-chronological", `/audit?projectId=${proj.id}&order=asc`],
  ["09c-journal-verification-results", "/audit?kind=verification_result"],
  ["15-project-records", "/projects"],
  ["16-project-record", `/projects/${proj.id}`],
  ["10-contractors", "/contractors"],
  ["11-settings", "/settings"],
];
for (const [name, path] of shots) {
  await desktop.goto(BASE + path, { waitUntil: "networkidle" });
  await desktop.waitForTimeout(600);
  await checkOverflow(desktop, `desktop ${path}`);
  await desktop.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

// Phantom dock open, and keyboard: Escape closes it.
await desktop.goto(`${BASE}/`, { waitUntil: "networkidle" });
await desktop.getByRole("button", { name: /^Ask Phantom/ }).click();
await desktop.getByRole("dialog", { name: "Phantom assistant" }).waitFor();
await desktop.waitForTimeout(800);
await desktop.screenshot({ path: `${OUT}/12-phantom-dock.png` });
await desktop.keyboard.press("Escape");
if (await desktop.getByRole("dialog", { name: "Phantom assistant" }).count())
  errors.push("Escape did not close the Phantom dock");

// Sorting the punch list by deadline.
await desktop.goto(`${BASE}/punch-list`, { waitUntil: "networkidle" });
await desktop.getByRole("button", { name: /Deadline/ }).click();
const sortState = await desktop.locator("th", { hasText: "Deadline" }).getAttribute("aria-sort");
if (sortState !== "ascending") errors.push(`Deadline sort state was ${sortState}`);

// Tablet and mobile layouts.
const tablet = await newPage({ width: 820, height: 1180 });
for (const [name, path] of [
  ["20-tablet-dashboard", "/"],
  ["21-tablet-punch-list", "/punch-list"],
]) {
  await tablet.goto(BASE + path, { waitUntil: "networkidle" });
  await checkOverflow(tablet, `tablet ${path}`);
  await tablet.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}
const mobile = await newPage({ width: 390, height: 844 });
for (const [name, path] of [
  ["30-mobile-dashboard", "/"],
  ["31-mobile-inspection", `/inspections/${inspection.id}`],
  ["32-mobile-defect", `/defects/${d0.id}`],
  ["34-mobile-punch-list", "/punch-list"],
  ["35-mobile-verification", `/verification?defect=${d0.id}`],
  ["36-mobile-audit", "/audit"],
  ["37-mobile-coordinator", "/coordinator"],
  ["39-mobile-project-record", `/projects/${proj.id}`],
  ["38-mobile-task", `/defects/${d3 ? d3.id : d0.id}`],
]) {
  await mobile.goto(BASE + path, { waitUntil: "networkidle" });
  await checkOverflow(mobile, `mobile ${path}`);
  await mobile.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}
await mobile.goto(`${BASE}/`, { waitUntil: "networkidle" });
await mobile.getByRole("button", { name: "Open menu" }).click();
await mobile.waitForTimeout(300);
await mobile.screenshot({ path: `${OUT}/33-mobile-menu.png` });
await mobile.keyboard.press("Escape");
if (await mobile.locator("#mobile-nav").count()) errors.push("Escape did not close the mobile menu");

await browser.close();
await writeFile(`${OUT}/console.log`, log.join("\n"));
console.log(`console errors: ${log.length}`);
log.slice(0, 20).forEach((l) => console.log("  " + l));
if (errors.length) {
  console.log("\nFAILURES:");
  errors.forEach((e) => console.log("  " + e));
  process.exit(1);
}
console.log("Screenshots saved to", OUT);
