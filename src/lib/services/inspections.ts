import "server-only";
import { randomUUID } from "node:crypto";
import { resolveProvider } from "@/lib/ai/provider";
import type { Defect, Inspection } from "@/lib/domain/types";
import { resolveVideo, saveEvidenceImage, saveVideo } from "@/lib/files";
import { HttpError } from "@/lib/http";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { recordAudit } from "./audit";

export async function listInspections(): Promise<Array<Inspection & { defectCount: number; projectName: string }>> {
  const db = await readDb();
  return [...db.inspections]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((i) => ({
      ...i,
      defectCount: db.defects.filter((d) => d.inspectionId === i.id && d.status !== "dismissed").length,
      projectName: db.projects.find((p) => p.id === i.projectId)?.name ?? "Unknown project",
    }));
}

export async function getInspection(id: string) {
  const db = await readDb();
  const inspection = db.inspections.find((i) => i.id === id);
  if (!inspection) return null;
  const defects = db.defects
    .filter((d) => d.inspectionId === id)
    .sort((a, b) => a.timestampSec - b.timestampSec);
  const project = db.projects.find((p) => p.id === inspection.projectId) ?? null;
  return { inspection, defects, project };
}

export async function createInspection(input: {
  file: File;
  title: string;
  projectId: string;
  location: string;
  inspector: string;
  durationSec?: number;
}): Promise<Inspection> {
  const { settings, projects } = await readDb();
  if (!projects.some((p) => p.id === input.projectId)) throw new HttpError(400, "Unknown project.");

  const video = await saveVideo(input.file, settings.maxUploadMb, input.durationSec ?? null);

  return mutateDb((db) => {
    const inspection: Inspection = {
      id: randomUUID(),
      projectId: input.projectId,
      title: input.title,
      location: input.location,
      inspector: input.inspector,
      video,
      status: "uploaded",
      provider: null,
      model: null,
      summary: null,
      error: null,
      createdAt: new Date().toISOString(),
      analyzedAt: null,
      isSample: false,
    };
    db.inspections.push(inspection);
    recordAudit(db, {
      action: "inspection.uploaded",
      entityType: "inspection",
      entityId: inspection.id,
      message: `Uploaded walkthrough video "${inspection.title}".`,
    });
    return inspection;
  });
}

/**
 * Run AI analysis [video-inspection-workflow 2, 3]. The long AI call happens outside the write queue,
 * with one mutation before (status → analyzing) and one after (results or failure).
 */
export async function analyzeInspection(id: string): Promise<Inspection> {
  const { inspection, settings } = await mutateDb((db) => {
    const found = db.inspections.find((i) => i.id === id);
    if (!found) throw new HttpError(404, "Inspection not found.");
    if (!found.video) throw new HttpError(400, "This inspection has no video to analyze.");
    if (found.status === "analyzing") throw new HttpError(409, "Analysis is already running.");
    found.status = "analyzing";
    found.error = null;
    return { inspection: structuredClone(found), settings: db.settings };
  });

  const provider = resolveProvider(settings);
  try {
    const result = await provider.analyzeInspection({
      video: resolveVideo(inspection.video!),
      title: inspection.title,
      location: inspection.location,
      focus: settings.inspectionFocus,
    });

    return await mutateDb((db) => {
      const target = db.inspections.find((i) => i.id === id)!;
      // Re-analysis replaces previous findings that have not been acted on yet.
      db.defects = db.defects.filter((d) => !(d.inspectionId === id && d.status === "open"));
      const now = new Date().toISOString();
      const defects: Defect[] = result.findings.map((f) => ({
        id: randomUUID(),
        inspectionId: id,
        projectId: target.projectId,
        title: f.title,
        description: f.description,
        category: f.category,
        severity: f.severity,
        location: f.location,
        timestampSec: f.timestampSec,
        confidence: f.confidence,
        recommendation: f.recommendation,
        status: "open",
        contractorId: null,
        dueDate: null,
        createdAt: now,
        updatedAt: now,
      }));
      db.defects.push(...defects);
      Object.assign(target, {
        status: "completed",
        provider: provider.name,
        model: provider.model,
        summary: result.summary,
        analyzedAt: now,
        error: null,
      } satisfies Partial<Inspection>);
      recordAudit(db, {
        action: "inspection.analyzed",
        entityType: "inspection",
        entityId: id,
        actor: provider.name === "gemini" ? `AI (${provider.model})` : "Demo AI",
        message: `AI analysis found ${defects.length} defect${defects.length === 1 ? "" : "s"}.`,
      });
      return structuredClone(target);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed.";
    await mutateDb((db) => {
      const target = db.inspections.find((i) => i.id === id);
      if (!target) return;
      target.status = "failed";
      target.error = message.slice(0, 500);
      recordAudit(db, {
        action: "inspection.analysis_failed",
        entityType: "inspection",
        entityId: id,
        actor: "System",
        message: `AI analysis failed: ${target.error}`,
      });
    });
    throw new HttpError(502, `AI analysis failed: ${message}`);
  }
}

/**
 * Attach still frames captured in the browser to an inspection's defects
 * [defect-detection-evidence 4.6]. One audit event per batch keeps the journal readable.
 */
export async function saveEvidenceFrames(
  inspectionId: string,
  frames: Array<{ defectId: string; file: File }>,
): Promise<number> {
  const db = await readDb();
  if (!db.inspections.some((i) => i.id === inspectionId)) throw new HttpError(404, "Inspection not found.");
  const valid = frames.filter((f) => db.defects.some((d) => d.id === f.defectId && d.inspectionId === inspectionId));
  if (valid.length === 0) throw new HttpError(400, "No frames matched this inspection's defects.");

  const saved: Array<{ defectId: string; fileName: string }> = [];
  for (const f of valid) saved.push({ defectId: f.defectId, fileName: await saveEvidenceImage(f.file) });

  return mutateDb((m) => {
    for (const { defectId, fileName } of saved) {
      const d = m.defects.find((x) => x.id === defectId);
      if (d) d.evidenceImage = fileName;
    }
    recordAudit(m, {
      action: "inspection.evidence_captured",
      entityType: "inspection",
      entityId: inspectionId,
      actor: "Phantom",
      message: `Captured ${saved.length} evidence frame${saved.length === 1 ? "" : "s"} from the walkthrough video.`,
    });
    return saved.length;
  });
}
