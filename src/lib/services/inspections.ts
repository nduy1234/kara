import "server-only";
import { randomUUID } from "node:crypto";
import { providerActor, resolveProvider } from "@/lib/ai/provider";
import { openLoad, PRIORITY_LABEL, recommendPriority, suggestContractor, suggestDueDate, suggestTrade } from "@/lib/domain/coordinator";
import { FRAME_LIMITS, PROVIDER_LABEL, type Database, type Defect, type Inspection } from "@/lib/domain/types";
import { loadFrames, saveFrames, saveVideo, type FrameUpload } from "@/lib/files";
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

/** Store a walkthrough video and its extracted frames [video-inspection-workflow 1, 6]. */
export async function createInspection(input: {
  file: File;
  frames: FrameUpload[];
  title: string;
  projectId: string;
  location: string;
  inspector: string;
  durationSec?: number;
}): Promise<Inspection> {
  const { settings, projects } = await readDb();
  if (!projects.some((p) => p.id === input.projectId)) throw new HttpError(400, "Unknown project.");

  const durationSec = input.durationSec ?? null;
  const frames = await saveFrames(input.frames, FRAME_LIMITS.inspection, durationSec);
  const video = await saveVideo(input.file, settings.maxUploadMb, durationSec);

  return mutateDb((db) => {
    const inspection: Inspection = {
      id: randomUUID(),
      projectId: input.projectId,
      title: input.title,
      location: input.location,
      inspector: input.inspector,
      video,
      frames,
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
      message: `Uploaded walkthrough video "${inspection.title}" with ${frames.length} extracted frame${frames.length === 1 ? "" : "s"}.`,
    });
    return inspection;
  });
}

/**
 * Run analysis on the stored frames [video-inspection-workflow 2, 3]. The long provider call
 * happens outside the write queue, with one mutation before and one after.
 */
export async function analyzeInspection(id: string): Promise<Inspection> {
  const { inspection, settings } = await mutateDb((db) => {
    const found = db.inspections.find((i) => i.id === id);
    if (!found) throw new HttpError(404, "Inspection not found.");
    if (!found.video) throw new HttpError(400, "This inspection has no video to analyze.");
    if (found.frames.length === 0) throw new HttpError(400, "This inspection has no extracted frames. Upload the video again.");
    if (found.status === "analyzing") throw new HttpError(409, "Analysis is already running.");
    found.status = "analyzing";
    found.error = null;
    return { inspection: structuredClone(found), settings: db.settings };
  });

  const provider = resolveProvider(settings);
  try {
    const frames = await loadFrames(inspection.frames);
    const result = await provider.analyzeInspection({
      frames,
      title: inspection.title,
      location: inspection.location,
      focus: settings.inspectionFocus,
      durationSec: inspection.video?.durationSec ?? null,
    });

    return await mutateDb((db) => {
      const target = db.inspections.find((i) => i.id === id)!;
      // Re-analysis replaces previous tasks that have not been acted on yet.
      db.defects = db.defects.filter(
        (d) => !(d.inspectionId === id && ["detected", "awaiting_review", "requires_human_review"].includes(d.status) && !d.approvedAt && d.notes.length === 0),
      );
      const now = new Date().toISOString();
      const defects: Defect[] = result.findings.map((f) => {
        // Evidence image and timestamp come from the frame the model pointed at.
        const frame = inspection.frames[f.frameIndex]!;
        return {
          id: randomUUID(),
          inspectionId: id,
          projectId: target.projectId,
          title: f.title,
          description: f.description,
          category: f.category,
          severity: f.severity,
          location: f.location,
          timestampSec: frame.timestampSec,
          confidence: f.confidence,
          recommendation: f.recommendation,
          status: "detected",
          priority: 3,
          suggestedTrade: "",
          suggestedContractorId: null,
          suggestedDueDate: null,
          approvedAt: null,
          notes: [],
          contractorId: null,
          dueDate: null,
          evidenceImage: frame.fileName,
          detectedAt: now,
          createdAt: now,
          updatedAt: now,
        };
      });
      db.defects.push(...defects);
      convertToTasks(db, defects, providerActor(provider));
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
        actor: providerActor(provider),
        message: provider.isRealAI
          ? `${PROVIDER_LABEL[provider.name]} analyzed ${frames.length} frames and found ${defects.length} defect${defects.length === 1 ? "" : "s"}, converted to repair tasks for review.`
          : `Demo mode attached ${defects.length} simulated sample finding${defects.length === 1 ? "" : "s"} to ${frames.length} frames. No AI analysis was performed.`,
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
        message: `Analysis failed: ${target.error}`,
      });
    });
    throw new HttpError(502, `Analysis failed: ${message}`);
  }
}

/**
 * The repair coordinator turns detected defects into repair tasks [repair-coordination 1].
 * It only fills in suggestions; it never assigns a contractor. Findings below the confidence
 * threshold go to "Requires human review", the rest to "Awaiting review".
 */
function convertToTasks(db: Database, defects: Defect[], detectedBy: string) {
  const today = new Date().toISOString().slice(0, 10);
  const load = openLoad(db.defects);
  for (const d of defects) {
    recordAudit(db, {
      action: "defect.detected",
      entityType: "defect",
      entityId: d.id,
      actor: detectedBy,
      message: `Detected "${d.title}" (${d.severity}, ${Math.round(d.confidence * 100)}% confidence) at ${d.timestampSec.toFixed(1)}s.`,
    });
    const rec = recommendPriority(d, { today, threshold: db.settings.confidenceThreshold });
    const contractor = suggestContractor(d, db.contractors, load);
    d.priority = rec.priority;
    d.suggestedTrade = suggestTrade(d);
    d.suggestedContractorId = contractor?.id ?? null;
    d.suggestedDueDate = suggestDueDate(rec.priority, today);
    d.status = d.confidence < db.settings.confidenceThreshold ? "requires_human_review" : "awaiting_review";
    recordAudit(db, {
      action: "task.created",
      entityType: "defect",
      entityId: d.id,
      actor: "Repair coordinator",
      message: `Created repair task "${d.title}": ${PRIORITY_LABEL[d.priority]} (${rec.reasons.join(", ")}), suggested ${d.suggestedTrade}${contractor ? ` · ${contractor.company}` : ""}, due ${d.suggestedDueDate}. ${
        d.status === "requires_human_review" ? "Requires human review because confidence is below the threshold." : "Awaiting inspector approval."
      }`,
    });
  }
}
