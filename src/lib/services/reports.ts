import "server-only";
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { uploadsDir } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { renderReport } from "@/lib/reports/pdf";
import { checkChain, sha256 } from "@/lib/store/journal-chain";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { recordAudit } from "./audit";
import { buildProjectRecord } from "./projects";

const FRAME = /^[0-9a-f-]{36}\.jpg$/;
const SAMPLE = /^samples\/([a-z-]+)\.svg$/;

/** JPEG bytes for an evidence image. Sample SVGs use their rasterized JPEG twins in /public/samples. */
async function loadImage(fileName: string): Promise<Uint8Array | null> {
  try {
    if (FRAME.test(fileName)) return await fs.readFile(path.join(/* turbopackIgnore: true */ uploadsDir, fileName));
    const m = SAMPLE.exec(fileName);
    if (m)
      return await fs.readFile(
        path.join(/* turbopackIgnore: true */ process.cwd(), "public", "samples", `${m[1]}.jpg`),
      );
  } catch {
    // Missing file: the report shows a placeholder.
  }
  return null;
}

export interface GeneratedReport {
  bytes: Uint8Array;
  fileName: string;
  reportId: string;
  sha256: string;
  pages: number;
}

/**
 * Build a PDF report for a project or one inspection [audit-journal-history 7] and record its
 * SHA-256 in the journal so the file can be matched to this moment in the record.
 */
export async function generateReport(scope: { projectId: string; inspectionId?: string }): Promise<GeneratedReport> {
  const db = await readDb();
  let projectId = scope.projectId;
  if (scope.inspectionId) {
    const i = db.inspections.find((x) => x.id === scope.inspectionId);
    if (!i) throw new HttpError(404, "Inspection not found.");
    projectId = i.projectId;
  }
  const record = buildProjectRecord(db, projectId, scope.inspectionId);
  if (!record) throw new HttpError(404, "Project not found.");
  const generatedAt = new Date().toISOString();
  const reportId = `RPT-${generatedAt.slice(0, 10).replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const journal = db.audit.filter((e) =>
    scope.inspectionId ? e.inspectionId === scope.inspectionId : e.projectId === projectId,
  );

  const { bytes, pages } = await renderReport({
    record,
    scope: scope.inspectionId ? "inspection" : "project",
    reportId,
    generatedAt,
    journal,
    integrity: checkChain(db.audit),
    threshold: db.settings.confidenceThreshold,
    loadImage,
  });
  const hash = sha256(bytes);
  const slug = (scope.inspectionId ? record.inspections[0]?.title : (record.project.name ?? "report"))!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

  await mutateDb((m) => {
    recordAudit(m, {
      action: "report.generated",
      entityType: scope.inspectionId ? "inspection" : "project",
      entityId: scope.inspectionId ?? projectId,
      links: { projectId },
      message: `Generated ${scope.inspectionId ? "inspection" : "project"} report ${reportId} (${pages} pages, ${journal.length} journal events, final status "${record.record.label}", SHA-256 ${hash}).`,
    });
  });
  return { bytes, fileName: `phantominspect-${slug || "report"}-${reportId}.pdf`, reportId, sha256: hash, pages };
}

export function pdfResponse(r: GeneratedReport): Response {
  const body = r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength) as ArrayBuffer;
  return new Response(body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${r.fileName}"`,
      "Content-Length": String(r.bytes.byteLength),
      "X-Report-Id": r.reportId,
      "X-Report-Sha256": r.sha256,
      "Cache-Control": "no-store",
    },
  });
}
