import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { after, before, beforeEach, describe, test } from "node:test";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import {
  analysis,
  bootApp,
  FakeOpenAI,
  FIXTURES,
  fixtureFile,
  params,
  rejectsWith,
  request,
  videoFile,
  type App,
} from "./harness";

let app: App;
let fake: FakeOpenAI;

before(async () => {
  app = await bootApp({ fakeOpenAI: true });
  fake = app.fake!;
});
after(() => app.shutdown());
beforeEach(() => app.reset());

const realJpeg = () => readFileSync(path.join(FIXTURES, "photo-1.jpg"));

/** Text drawn in a PDF made by pdf-lib: inflate content streams and decode the hex strings shown with Tj. */
async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const out: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    if (obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) continue;
    let content: string;
    try {
      const filter = obj.dict.get(PDFName.of("Filter"));
      content = Buffer.from(filter === PDFName.of("FlateDecode") ? inflateSync(obj.contents) : obj.contents).toString(
        "latin1",
      );
    } catch {
      continue;
    }
    for (const m of content.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) out.push(Buffer.from(m[1]!, "hex").toString("latin1"));
    for (const m of content.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) out.push(m[1]!);
  }
  return out.join("\n");
}

async function imageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  let n = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) n++;
  }
  return n;
}

/** A full repair cycle with real JPEG frames: upload, analyze, approve, repair, verify, decide. */
async function workflow() {
  const db0 = await app.store.readDb();
  const projectId = db0.projects[0]!.id;
  const frames = [0, 1, 2].map((i) => ({
    timestampSec: i * 5 + 1,
    file: new File([realJpeg()], `f${i}.jpg`, { type: "image/jpeg" }),
  }));
  const inspection = await app.inspections.createInspection({
    file: fixtureFile("walkthrough.webm", "video/webm"),
    frames,
    title: "Report walkthrough",
    projectId,
    location: "Level 5",
    inspector: "QA",
    durationSec: 16,
  });
  fake.reply(
    FakeOpenAI.completion(
      analysis([
        { title: "Diagonal crack at window", category: "wall_crack", severity: "major", frameIndex: 1 },
        { title: "Paint overspray", category: "incomplete_finishing", frameIndex: 2, confidence: 0.9 },
      ]),
    ),
  );
  await app.inspections.analyzeInspection(inspection.id);
  const db = await app.store.readDb();
  const crack = db.defects.find((d) => d.inspectionId === inspection.id && d.title.startsWith("Diagonal"))!;
  await app.defects.approveTask(crack.id, { contractorId: db.contractors[0]!.id });
  await app.defects.updateDefect(crack.id, { status: "in_progress" });
  await app.defects.updateDefect(crack.id, { status: "repair_submitted" });
  await app.defects.addTaskNote(crack.id, "Contractor sent photos");
  fake.reply(
    FakeOpenAI.completion({
      verdict: "verified",
      confidence: 0.5,
      reasoning: "The crack is not visible in AFTER 0.",
      sameLocation: "yes",
      evidenceQuality: "good",
      bestAfterFrameIndex: 0,
      observations: [{ afterFrameIndex: 0, finding: "Patched", kind: "resolved" }],
      remainingDamage: [],
      limitations: [],
    }),
  );
  const v = await app.verifications.verifyRepair(crack.id, {
    kind: "images",
    frames: [{ timestampSec: 0, file: new File([realJpeg()], "after.jpg", { type: "image/jpeg" }) }],
  });
  await app.verifications.overrideVerification(v.id, "verified", "Checked on site");
  return { inspection, crack, verification: v, projectId };
}

describe("audit journal creation [audit-journal-history 1–2]", () => {
  test("every step of the workflow is journaled, linked, and hash-chained", async () => {
    const { inspection, crack, verification } = await workflow();
    const db = await app.store.readDb();
    const forTask = db.audit.filter((e) => e.defectId === crack.id).map((e) => e.action);
    for (const action of [
      "defect.detected",
      "evidence.recorded",
      "task.created",
      "task.approved",
      "defect.updated",
      "task.note_added",
      "verification.started",
      "verification.completed",
      "verification.approved",
    ]) {
      assert.ok(forTask.includes(action), `missing ${action}`);
    }
    assert.ok(db.audit.some((e) => e.action === "inspection.uploaded" && e.inspectionId === inspection.id));
    assert.ok(db.audit.some((e) => e.action === "inspection.analyzed" && e.inspectionId === inspection.id));
    const decided = db.audit.find((e) => e.action === "verification.approved")!;
    assert.equal(decided.entityId, verification.id);
    assert.equal(decided.projectId, inspection.projectId);

    db.audit.forEach((e, i) => assert.equal(e.seq, i + 1));
    assert.equal((await app.journal.journalIntegrity()).ok, true);
    const out = execFileSync(process.execPath, ["scripts/verify-journal.mjs", path.join(app.dataDir, "db.json")], {
      encoding: "utf8",
    });
    assert.match(out, new RegExp(`OK  ${db.audit.length} events verified`));
  });

  test("the journal can be filtered and exported", async () => {
    const { crack } = await workflow();
    const page = await app.journal.queryJournal(
      app.journal.parseJournalFilter((k) => ({ defectId: crack.id, kind: "verification_result" })[k], { limit: 100 }),
    );
    assert.ok(page.events.length >= 1);
    assert.ok(page.events.every((e) => e.defectId === crack.id && e.kind === "verification_result"));
    const csv = await app.journal.journalCsv(
      app.journal.parseJournalFilter((k) => ({ defectId: crack.id })[k], { limit: 100 }),
    );
    assert.ok(csv.split("\r\n").length > 5);
  });

  test("history cannot be rewritten: an edit is rejected and nothing is saved", async () => {
    await workflow();
    const onDisk = readFileSync(path.join(app.dataDir, "db.json"), "utf8");
    await assert.rejects(
      app.store.mutateDb((db) => {
        db.audit[2]!.message = "rewritten";
      }),
      /Integrity violation: Journal events #3 was changed/,
    );
    await assert.rejects(
      app.store.mutateDb((db) => {
        db.verifications[0]!.verdict = "not_fixed";
      }),
      /Record a decision instead/,
    );
    await assert.rejects(
      app.store.mutateDb((db) => {
        db.audit.pop();
      }),
      /were removed/,
    );
    assert.equal(readFileSync(path.join(app.dataDir, "db.json"), "utf8"), onDisk);
    assert.equal((await app.journal.journalIntegrity()).ok, true);
  });

  test("data survives a restart: the store reloads exactly what was saved", async () => {
    await workflow();
    const before = JSON.stringify(await app.store.readDb());
    const state = (globalThis as unknown as Record<string, { db: unknown }>).__phantominspect_store__!;
    state.db = null;
    assert.equal(JSON.stringify(await app.store.readDb()), before);
  });

  test("a corrupt database file is reported and left untouched, never replaced with sample data", async () => {
    await app.store.readDb();
    const file = path.join(app.dataDir, "db.json");
    writeFileSync(file, '{"version": 5, "audit": [');
    const state = (globalThis as unknown as Record<string, { db: unknown }>).__phantominspect_store__!;
    state.db = null;
    await assert.rejects(app.store.readDb(), /db\.json is not valid JSON.*left untouched/);
    assert.equal(readFileSync(file, "utf8"), '{"version": 5, "audit": [');
  });
});

describe("PDF report generation [audit-journal-history 6–7]", () => {
  const SECTIONS = [
    "FINAL INSPECTION STATUS",
    "Project information",
    "Inspection summary",
    "Detected defects and repairs",
    "Repair verification",
    "Inspection journal",
    "Not a code, safety, or inspection certification",
  ];

  test("an inspection report is a valid PDF with every section, evidence images, and a journaled hash", async () => {
    const { inspection } = await workflow();
    const report = await app.reports.generateReport({ projectId: "", inspectionId: inspection.id });
    assert.equal(Buffer.from(report.bytes.subarray(0, 5)).toString(), "%PDF-");
    const doc = await PDFDocument.load(report.bytes);
    assert.equal(doc.getPageCount(), report.pages);
    const text = await pdfText(report.bytes);
    for (const s of SECTIONS) assert.ok(text.includes(s), `missing section: ${s}`);
    assert.ok(text.includes("Diagonal crack at window"));
    assert.ok(text.includes("Report walkthrough"));
    assert.ok((await imageCount(report.bytes)) >= 2, "original and follow-up evidence are embedded");

    const { createHash } = await import("node:crypto");
    assert.equal(report.sha256, createHash("sha256").update(report.bytes).digest("hex"));
    const event = (await app.store.readDb()).audit.at(-1)!;
    assert.equal(event.action, "report.generated");
    assert.ok(event.message.includes(report.sha256));
  });

  test("a project report covers the seeded sample data and labels it", async () => {
    const projectId = (await app.store.readDb()).projects[0]!.id;
    const report = await app.reports.generateReport({ projectId });
    const text = await pdfText(report.bytes);
    assert.ok(text.includes("Project inspection record"));
    assert.ok(/sample/i.test(text));
  });

  test("a missing or corrupted evidence image becomes a placeholder instead of failing the report", async () => {
    const { inspection, crack } = await workflow();
    writeFileSync(path.join(app.dataDir, "uploads", crack.evidenceImage!), "corrupted");
    const report = await app.reports.generateReport({ projectId: "", inspectionId: inspection.id });
    assert.ok(report.pages >= 1);
  });

  test("the report route returns a PDF download; unknown records are 404 and bad ids 400", async () => {
    const { inspection } = await workflow();
    const route = await import("@/app/api/inspections/[id]/report/route");
    const res = await route.POST(
      request(`/api/inspections/${inspection.id}/report`, { method: "POST" }),
      params({ id: inspection.id }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/pdf");
    assert.match(
      res.headers.get("content-disposition") ?? "",
      /^attachment; filename="phantominspect-report-walkthrough-RPT-\d{8}-[0-9A-F]{6}\.pdf"$/,
    );
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(Number(res.headers.get("content-length")), (await res.arrayBuffer()).byteLength);
    const missing = await route.POST(request("/api/x", { method: "POST" }), params({ id: crypto.randomUUID() }));
    assert.equal(missing.status, 404);
    const bad = await route.POST(request("/api/x", { method: "POST" }), params({ id: "../../etc/passwd" }));
    assert.equal(bad.status, 400);
    await rejectsWith(app.reports.generateReport({ projectId: crypto.randomUUID() }), 404);
  });

  test("a video without an analysis still reports cleanly", async () => {
    const projectId = (await app.store.readDb()).projects[0]!.id;
    const i = await app.inspections.createInspection({
      file: videoFile(),
      frames: [{ timestampSec: 1, file: new File([realJpeg()], "a.jpg", { type: "image/jpeg" }) }],
      title: "Not analyzed yet",
      projectId,
      location: "",
      inspector: "QA",
      durationSec: 5,
    });
    const report = await app.reports.generateReport({ projectId: "", inspectionId: i.id });
    assert.match(await pdfText(report.bytes), /Awaiting analysis/);
  });
});
