import "server-only";
import { randomUUID } from "node:crypto";
import { assertProviderReady, providerActor, resolveProvider } from "@/lib/ai/provider";
import {
  openLoad,
  PRIORITY_LABEL,
  recommendPriority,
  suggestContractor,
  suggestDueDate,
  suggestTrade,
} from "@/lib/domain/coordinator";
import { dedupeFindings } from "@/lib/domain/findings";
import {
  CATEGORY_LABEL,
  FRAME_LIMITS,
  PROVIDER_LABEL,
  type Database,
  type Defect,
  type FrameRef,
  type Inspection,
} from "@/lib/domain/types";
import { formatTimestamp } from "@/lib/utils";
import { checkVideo, loadFrames, saveFrames, saveVideo, type FrameUpload } from "@/lib/files";
import { HttpError } from "@/lib/http";
import { runExclusive } from "@/lib/jobs";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { recordAudit } from "./audit";
import { frameMedia, shortHash, syncInspectionClosure } from "./record";

export async function listInspections(): Promise<Array<Inspection & { defectCount: number; projectName: string }>> {
  const db = await readDb();
  return db.inspections
    .filter((i) => !i.archivedAt)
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
  const defects = db.defects.filter((d) => d.inspectionId === id).sort((a, b) => a.timestampSec - b.timestampSec);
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
  await checkVideo(input.file, settings.maxUploadMb); // before any file is written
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
      analyses: [],
      closedAt: null,
    };
    db.inspections.push(inspection);
    recordAudit(db, {
      action: "inspection.uploaded",
      entityType: "inspection",
      entityId: inspection.id,
      message: `Uploaded walkthrough video "${inspection.title}" (${(video.sizeBytes / 1048576).toFixed(1)} MB, SHA-256 ${shortHash(video.sha256)}…) with ${frames.length} extracted frame${frames.length === 1 ? "" : "s"}.`,
      media: frames
        .filter((_, i) => i % Math.max(1, Math.ceil(frames.length / 4)) === 0)
        .slice(0, 4)
        .map((f) => frameMedia(f)),
    });
    return inspection;
  });
}

/**
 * Run analysis on the stored frames [video-inspection-workflow 2, 3]. The long provider call
 * happens outside the write queue, with one mutation before and one after.
 */
export function analyzeInspection(id: string): Promise<Inspection> {
  return runExclusive(`analyze:${id}`, "Analysis is already running.", () => runAnalysis(id));
}

async function runAnalysis(id: string): Promise<Inspection> {
  const { inspection, settings } = await mutateDb((db) => {
    const found = db.inspections.find((i) => i.id === id);
    if (!found) throw new HttpError(404, "Inspection not found.");
    if (found.isSample) throw new HttpError(409, "Sample inspections use illustrations and cannot be analyzed.");
    if (!found.video) throw new HttpError(400, "This inspection has no video to analyze.");
    if (found.frames.length === 0)
      throw new HttpError(400, "This inspection has no extracted frames. Upload the video again.");
    // Missing credentials are a setup problem: refuse before anything changes [video-inspection-workflow 5.4, 5.7].
    assertProviderReady(db.settings);
    // "analyzing" with no running job means the server stopped mid-analysis; the run can restart.
    if (found.status === "analyzing") {
      recordAudit(db, {
        action: "inspection.analysis_failed",
        entityType: "inspection",
        entityId: id,
        actor: "System",
        message: "An earlier analysis was interrupted before it finished. Starting it again.",
      });
    }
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
      const now = new Date().toISOString();
      // Re-analysis supersedes unreviewed tasks from earlier runs. They are kept, dismissed, and journaled.
      for (const old of db.defects) {
        if (old.inspectionId !== id || old.supersededAt || old.approvedAt || old.notes.length > 0) continue;
        if (!["detected", "awaiting_review", "requires_human_review"].includes(old.status)) continue;
        old.supersededAt = now;
        old.status = "dismissed";
        old.updatedAt = now;
        old.notes.push({
          id: randomUUID(),
          at: now,
          author: "System",
          text: `Superseded by re-analysis on ${now.slice(0, 10)}. Replaced by the new run's findings.`,
        });
        recordAudit(db, {
          action: "task.superseded",
          entityType: "defect",
          entityId: old.id,
          actor: "System",
          message: `"${old.title}" was superseded by a new analysis run and dismissed. Its evidence and history are kept.`,
        });
      }
      // One task per defect: drop repeats in this response and findings already tracked as live tasks.
      const { unique, duplicates } = dedupeFindings(
        result.findings,
        db.defects.filter((d) => d.inspectionId === id && !d.supersededAt && d.status !== "dismissed"),
      );
      const defects: Defect[] = unique.map((f) => {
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
          supersededAt: null,
          detectedAt: now,
          createdAt: now,
          updatedAt: now,
        };
      });
      db.defects.push(...defects);
      convertToTasks(db, defects, providerActor(provider), inspection.frames);
      Object.assign(target, {
        status: "completed",
        provider: provider.name,
        model: provider.model,
        summary: result.summary,
        analyzedAt: now,
        error: null,
      } satisfies Partial<Inspection>);
      target.analyses.push({
        at: now,
        provider: provider.name,
        model: provider.model,
        summary: result.summary,
        findings: defects.length,
        frames: frames.length,
      });
      recordAudit(db, {
        action: "inspection.analyzed",
        entityType: "inspection",
        entityId: id,
        actor: providerActor(provider),
        message:
          (provider.isRealAI
            ? `${PROVIDER_LABEL[provider.name]} analyzed ${frames.length} frames and found ${defects.length} defect${defects.length === 1 ? "" : "s"}, converted to repair tasks for review.`
            : `Demo mode attached ${defects.length} simulated sample finding${defects.length === 1 ? "" : "s"} to ${frames.length} frames. No AI analysis was performed.`) +
          (duplicates.length
            ? ` Skipped ${duplicates.length} duplicate finding${duplicates.length === 1 ? "" : "s"} (${duplicates.map((d) => `"${d.finding.title}" ${d.reason === "repeated" ? "repeated in the response" : "already a task"}`).join(", ")}).`
            : ""),
      });
      syncInspectionClosure(db, id);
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
function convertToTasks(db: Database, defects: Defect[], detectedBy: string, frames: FrameRef[]) {
  const today = new Date().toISOString().slice(0, 10);
  const load = openLoad(db.defects);
  for (const d of defects) {
    recordAudit(db, {
      action: "defect.detected",
      entityType: "defect",
      entityId: d.id,
      actor: detectedBy,
      message: `Detected "${d.title}" (${CATEGORY_LABEL[d.category]}, ${d.severity}, ${Math.round(d.confidence * 100)}% confidence) at ${formatTimestamp(d.timestampSec)}.`,
    });
    const frame = frames.find((f) => f.fileName === d.evidenceImage);
    recordAudit(db, {
      action: "evidence.recorded",
      entityType: "defect",
      entityId: d.id,
      actor: "System",
      message: `Original evidence for "${d.title}": analyzed frame at ${formatTimestamp(d.timestampSec)} (SHA-256 ${shortHash(frame?.sha256)}…).`,
      media: frame ? [frameMedia(frame, "Original evidence")] : [],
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
      message: `Recommended repair for "${d.title}": ${d.recommendation || "no corrective action given"} Task created at ${PRIORITY_LABEL[d.priority]} (${rec.reasons.join(", ")}), suggested ${d.suggestedTrade}${contractor ? ` · ${contractor.company}` : ""}, due ${d.suggestedDueDate}. ${
        d.status === "requires_human_review"
          ? "Requires human review because confidence is below the threshold."
          : "Awaiting inspector approval."
      }`,
    });
  }
}
