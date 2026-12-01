import "server-only";
import { randomUUID } from "node:crypto";
import { providerActor, resolveProvider } from "@/lib/ai/provider";
import { DEFECT_STATUS_LABEL, statusAfterOverride, statusAfterVerdict, VERIFIABLE_STATUSES } from "@/lib/domain/status";
import type { VerificationResult } from "@/lib/domain/schemas";
import { FRAME_LIMITS, type Verdict, type Verification } from "@/lib/domain/types";
import { loadFrames, saveFrames, saveVideo, type FrameUpload } from "@/lib/files";
import { HttpError } from "@/lib/http";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { humanize } from "@/lib/utils";
import { recordAudit } from "./audit";
import { listDefects } from "./defects";

/** Upload a follow-up video with extracted frames and judge the repair [repair-verification 1–3]. */
export async function verifyRepair(
  defectId: string,
  file: File,
  frameUploads: FrameUpload[],
  durationSec: number | null,
): Promise<Verification> {
  const db = await readDb();
  const defect = db.defects.find((d) => d.id === defectId);
  if (!defect) throw new HttpError(404, "Defect not found.");
  const hadVerification = db.verifications.some((v) => v.defectId === defectId);
  if (!VERIFIABLE_STATUSES.includes(defect.status) || (defect.status === "requires_human_review" && !hadVerification)) {
    throw new HttpError(409, `Only submitted repairs can be verified. This task is "${DEFECT_STATUS_LABEL[defect.status]}".`);
  }
  const settings = db.settings;
  const frames = await saveFrames(frameUploads, FRAME_LIMITS.verification, durationSec);
  const video = await saveVideo(file, settings.maxUploadMb, durationSec);
  const provider = resolveProvider(settings);
  const previousStatus = defect.status;
  await mutateDb((m) => {
    const t = m.defects.find((d) => d.id === defectId);
    if (!t) return;
    t.status = "verification_pending";
    t.updatedAt = new Date().toISOString();
    recordAudit(m, {
      action: "verification.started",
      entityType: "defect",
      entityId: defectId,
      message: `Uploaded follow-up evidence for "${t.title}" (${frames.length} frames). Status ${DEFECT_STATUS_LABEL[previousStatus]} → ${DEFECT_STATUS_LABEL.verification_pending}.`,
    });
  });

  let result: VerificationResult;
  try {
    // The original evidence frame is the BEFORE image when it is a real uploaded frame.
    const beforeRef = defect.evidenceImage && /^[0-9a-f-]{36}\.jpg$/.test(defect.evidenceImage)
      ? { fileName: defect.evidenceImage, timestampSec: defect.timestampSec }
      : null;
    const [before] = beforeRef ? await loadFrames([beforeRef]).catch(() => [null]) : [null];
    const after = await loadFrames(frames);
    result = await provider.verifyRepair({ defect, before: before ?? null, after });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification failed.";
    await mutateDb((m) => {
      const t = m.defects.find((d) => d.id === defectId);
      if (t && t.status === "verification_pending") t.status = previousStatus;
      recordAudit(m, {
        action: "verification.failed",
        entityType: "defect",
        entityId: defectId,
        actor: "System",
        message: `Repair verification failed for "${defect.title}": ${message.slice(0, 300)}`,
      });
    });
    throw new HttpError(502, `Verification failed: ${message}`);
  }

  return mutateDb((m) => {
    const target = m.defects.find((d) => d.id === defectId);
    if (!target) throw new HttpError(404, "Defect not found.");
    const verification: Verification = {
      id: randomUUID(),
      defectId,
      video,
      frames,
      verdict: result.verdict,
      confidence: result.confidence,
      reasoning: result.reasoning,
      provider: provider.name,
      model: provider.model,
      override: null,
      createdAt: new Date().toISOString(),
    };
    m.verifications.push(verification);

    const next = statusAfterVerdict(result.verdict, result.confidence, m.settings.confidenceThreshold);
    const statusNote = ` Status → ${DEFECT_STATUS_LABEL[next]}.${next === "requires_human_review" ? " An inspector must decide." : ""}`;
    if (target.status === "verification_pending") {
      target.status = next;
      target.updatedAt = verification.createdAt;
    }
    recordAudit(m, {
      action: "verification.completed",
      entityType: "verification",
      entityId: verification.id,
      actor: providerActor(provider),
      message: `${provider.isRealAI ? "Repair check" : "Simulated repair check (Demo mode)"} for "${target.title}": ${humanize(result.verdict)} (${Math.round(result.confidence * 100)}% confidence).${statusNote}`,
    });
    return verification;
  });
}

/** Manual override of an AI verdict [repair-verification 4]. */
export async function overrideVerification(id: string, verdict: Verdict, reason: string): Promise<Verification> {
  return mutateDb((db) => {
    const v = db.verifications.find((x) => x.id === id);
    if (!v) throw new HttpError(404, "Verification not found.");
    const defect = db.defects.find((d) => d.id === v.defectId);
    if (!defect) throw new HttpError(404, "Defect not found.");

    v.override = { verdict, reason, at: new Date().toISOString() };
    // The inspector's decision is final, so apply it regardless of confidence.
    const next = statusAfterOverride(verdict);
    if (["verification_pending", "visually_verified", "unresolved", "requires_human_review", "repair_submitted"].includes(defect.status)) {
      defect.status = next;
      defect.updatedAt = v.override.at;
    }
    defect.notes.push({ id: randomUUID(), at: v.override.at, author: "Lead Inspector", text: `Override: ${humanize(verdict)}. ${reason}` });
    recordAudit(db, {
      action: "verification.overridden",
      entityType: "verification",
      entityId: v.id,
      message: `Inspector overrode verdict for "${defect.title}" (${humanize(v.verdict)} → ${humanize(verdict)}): ${reason}. Status → ${DEFECT_STATUS_LABEL[defect.status]}.`,
    });
    return structuredClone(v);
  });
}

export async function listRecentVerifications(limit = 10) {
  const db = await readDb();
  return [...db.verifications]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((v) => {
      const d = db.defects.find((x) => x.id === v.defectId);
      return { v, d: d ? { id: d.id, title: d.title } : null };
    });
}

/** Tasks waiting on verification: submitted, in progress, or verified-but-undecided [repair-verification 5]. */
export async function listVerificationQueue() {
  const db = await readDb();
  const verified = new Set(db.verifications.map((v) => v.defectId));
  const tasks = await listDefects();
  return tasks.filter(
    (d) => d.status === "repair_submitted" || d.status === "verification_pending" || (d.status === "requires_human_review" && verified.has(d.id)),
  );
}
