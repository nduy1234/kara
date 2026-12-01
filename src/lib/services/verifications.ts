import "server-only";
import { randomUUID } from "node:crypto";
import { providerActor, resolveProvider } from "@/lib/ai/provider";
import { DEFECT_STATUS_LABEL, statusAfterOverride, VERIFIABLE_STATUSES } from "@/lib/domain/status";
import type { VerificationResult } from "@/lib/domain/schemas";
import { FRAME_LIMITS, OUTCOME_LABEL, type FrameRef, type Verdict, type Verification, type VideoRef } from "@/lib/domain/types";
import { complianceLanguageWarning, decideOutcome, isSafetyCritical, outcomeForVerdict } from "@/lib/domain/verification";
import { loadFrames, saveFrames, saveVideo, type FrameUpload } from "@/lib/files";
import { HttpError } from "@/lib/http";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { AFTER_ILLUSTRATION } from "@/lib/store/migrate";
import { humanize } from "@/lib/utils";
import { DEMO_ACTOR, recordAudit } from "./audit";
import { listDefects } from "./defects";

export type FollowUpEvidence =
  | { kind: "video"; file: File; frames: FrameUpload[]; durationSec: number | null }
  | { kind: "images"; frames: FrameUpload[] }
  | { kind: "sample" };

const REAL_FRAME = /^[0-9a-f-]{36}\.jpg$/;

/**
 * Before/after repair verification [repair-verification 1–6]: retrieve the original evidence,
 * store the follow-up evidence, compare, decide one of three outcomes, update the task, and journal it.
 */
export async function verifyRepair(defectId: string, evidence: FollowUpEvidence): Promise<Verification> {
  const db = await readDb();
  const defect = db.defects.find((d) => d.id === defectId);
  if (!defect) throw new HttpError(404, "Repair task not found.");
  const previous = db.verifications.filter((v) => v.defectId === defectId);
  if (!VERIFIABLE_STATUSES.includes(defect.status) || (defect.status === "requires_human_review" && previous.length === 0)) {
    throw new HttpError(409, `Only submitted repairs can be verified. This task is "${DEFECT_STATUS_LABEL[defect.status]}".`);
  }
  const settings = db.settings;
  const provider = resolveProvider(settings);
  const inspection = db.inspections.find((i) => i.id === defect.inspectionId);

  // Seeded sample evidence exists only for sample tasks, and only in Demo mode.
  if (evidence.kind === "sample" && (provider.isRealAI || !inspection?.isSample)) {
    throw new HttpError(400, "Sample follow-up evidence is only available for sample tasks in Demo mode.");
  }

  let frames: FrameRef[];
  let video: VideoRef | null = null;
  if (evidence.kind === "sample") {
    frames = [{ fileName: AFTER_ILLUSTRATION[defect.category], timestampSec: 0 }];
  } else {
    const duration = evidence.kind === "video" ? evidence.durationSec : null;
    frames = await saveFrames(evidence.frames, FRAME_LIMITS.verification, duration);
    if (evidence.kind === "video") video = await saveVideo(evidence.file, settings.maxUploadMb, duration);
  }

  // Original evidence: the stored frame, or the sample illustration for seeded data.
  const before: FrameRef | null = defect.evidenceImage ? { fileName: defect.evidenceImage, timestampSec: defect.timestampSec } : null;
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
      message: `Uploaded follow-up ${evidence.kind === "sample" ? "sample evidence" : evidence.kind} for "${t.title}" (${frames.length} image${frames.length === 1 ? "" : "s"}). Status ${DEFECT_STATUS_LABEL[previousStatus]} → ${DEFECT_STATUS_LABEL.verification_pending}.`,
    });
  });

  let result: VerificationResult;
  try {
    const [beforeData] = before && REAL_FRAME.test(before.fileName) ? await loadFrames([before]).catch(() => [null]) : [null];
    const after = evidence.kind === "sample" ? [] : await loadFrames(frames);
    result = await provider.verifyRepair({
      defect,
      before: beforeData ?? null,
      after,
      afterCount: frames.length,
      attempt: previous.length + 1,
      sample: evidence.kind === "sample",
    });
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
        message: `Repair verification failed for "${defect.title}": ${message.slice(0, 300)}. Status restored to ${DEFECT_STATUS_LABEL[previousStatus]}.`,
      });
    });
    throw new HttpError(502, `Verification failed: ${message}`);
  }

  return mutateDb((m) => {
    const target = m.defects.find((d) => d.id === defectId);
    if (!target) throw new HttpError(404, "Repair task not found.");
    const safetyCritical = isSafetyCritical(target);
    const decision = decideOutcome(result, { threshold: m.settings.confidenceThreshold, safetyCritical });
    const warning = complianceLanguageWarning(`${result.reasoning} ${result.observations.map((o) => o.finding).join(" ")}`);
    const verification: Verification = {
      id: randomUUID(),
      defectId,
      video,
      sourceType: evidence.kind,
      frames,
      before,
      verdict: result.verdict,
      confidence: result.confidence,
      reasoning: result.reasoning,
      sameLocation: result.sameLocation,
      evidenceQuality: result.evidenceQuality,
      bestAfterIndex: result.bestAfterFrameIndex,
      observations: result.observations,
      remainingDamage: result.remainingDamage,
      limitations: warning ? [...result.limitations, warning] : result.limitations,
      outcome: decision.outcome,
      outcomeReasons: decision.reasons,
      requiresHumanApproval: decision.requiresHumanApproval,
      safetyCritical,
      provider: provider.name,
      model: provider.model,
      override: null,
      createdAt: new Date().toISOString(),
    };
    m.verifications.push(verification);
    if (target.status === "verification_pending") {
      target.status = decision.status;
      target.updatedAt = verification.createdAt;
    }
    recordAudit(m, {
      action: "verification.completed",
      entityType: "verification",
      entityId: verification.id,
      actor: providerActor(provider),
      message: `${provider.isRealAI ? "Before/after comparison" : "Simulated comparison (Demo mode)"} for "${target.title}": ${OUTCOME_LABEL[decision.outcome]} (${humanize(result.verdict)}, ${Math.round(result.confidence * 100)}% confidence, ${frames.length} follow-up image${frames.length === 1 ? "" : "s"}). ${decision.reasons.join(" ")} Status → ${DEFECT_STATUS_LABEL[target.status]}.`,
    });
    return verification;
  });
}

/**
 * Human decision on a verification [repair-verification 4]: approve the result or set a different
 * verdict. Final regardless of confidence; required for safety-critical repairs.
 */
export async function overrideVerification(id: string, verdict: Verdict, reason: string, acknowledgeSafety = false): Promise<Verification> {
  return mutateDb((db) => {
    const v = db.verifications.find((x) => x.id === id);
    if (!v) throw new HttpError(404, "Verification not found.");
    const defect = db.defects.find((d) => d.id === v.defectId);
    if (!defect) throw new HttpError(404, "Repair task not found.");
    const latest = db.verifications.filter((x) => x.defectId === v.defectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latest?.id !== v.id) throw new HttpError(409, "Only the latest verification for a task can be decided.");

    if (verdict === "verified" && v.safetyCritical && !acknowledgeSafety) {
      throw new HttpError(400, "Marking a safety-critical repair visually verified needs your explicit acknowledgment that PhantomInspect does not certify safety or compliance.");
    }
    const approval = verdict === v.verdict;
    v.override = { verdict, reason, at: new Date().toISOString() };
    v.requiresHumanApproval = false;
    v.outcome = outcomeForVerdict(verdict);
    const next = statusAfterOverride(verdict);
    if (["verification_pending", "visually_verified", "unresolved", "requires_human_review", "repair_submitted"].includes(defect.status)) {
      defect.status = next;
      defect.updatedAt = v.override.at;
    }
    defect.notes.push({
      id: randomUUID(),
      at: v.override.at,
      author: DEMO_ACTOR,
      text: `${approval ? "Approved verification result" : "Overrode verification"}: ${OUTCOME_LABEL[v.outcome]}. ${reason}`,
    });
    recordAudit(db, {
      action: approval ? "verification.approved" : "verification.overridden",
      entityType: "verification",
      entityId: v.id,
      message: approval
        ? `Inspector approved the ${OUTCOME_LABEL[v.outcome].toLowerCase()} result for "${defect.title}"${v.safetyCritical ? " (safety-critical)" : ""}: ${reason}. Status → ${DEFECT_STATUS_LABEL[defect.status]}.`
        : `Inspector overrode verdict for "${defect.title}" (${humanize(v.verdict)} → ${humanize(verdict)}): ${reason}. Status → ${DEFECT_STATUS_LABEL[defect.status]}.`,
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

/** Tasks waiting on verification: submitted, pending, or verified-but-undecided [repair-verification 5]. */
export async function listVerificationQueue() {
  const db = await readDb();
  const verified = new Set(db.verifications.map((v) => v.defectId));
  const tasks = await listDefects();
  return tasks.filter(
    (d) => d.status === "repair_submitted" || d.status === "verification_pending" || (d.status === "requires_human_review" && verified.has(d.id)),
  );
}

/** Every task, for the "choose a defect" picker, with whether it can be verified now. */
export async function listVerifiableChoices() {
  const db = await readDb();
  const verified = new Set(db.verifications.map((v) => v.defectId));
  const tasks = await listDefects();
  return tasks.map((d) => ({
    id: d.id,
    title: d.title,
    status: d.status,
    canVerify: VERIFIABLE_STATUSES.includes(d.status) && !(d.status === "requires_human_review" && !verified.has(d.id)),
  }));
}
