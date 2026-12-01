import { ZodError } from "zod";
import {
  AnalysisResultSchema,
  VerificationResultSchema,
  type AnalysisResult,
  type VerificationResult,
} from "@/lib/domain/schemas";

/** Turn a schema failure into one readable sentence. */
function readable(err: unknown): never {
  if (err instanceof ZodError) {
    const i = err.issues[0];
    throw new Error(
      `The AI response did not match the required format${i ? ` (${i.path.join(".") || "root"}: ${i.message})` : ""}.`,
    );
  }
  throw err;
}

/** Validate model output and require every finding to reference a frame that was sent. */
export function validateAnalysis(raw: unknown, frameCount: number): AnalysisResult {
  let result: AnalysisResult;
  try {
    result = AnalysisResultSchema.parse(raw);
  } catch (err) {
    readable(err);
  }
  const bad = result.findings.find((f) => f.frameIndex >= frameCount);
  if (bad) throw new Error(`The model referenced frame ${bad.frameIndex}, but only ${frameCount} frames were sent.`);
  return result;
}

/** Validate a comparison and keep frame references inside the follow-up evidence that was sent. */
export function validateVerification(raw: unknown, afterCount: number): VerificationResult {
  let result: VerificationResult;
  try {
    result = VerificationResultSchema.parse(raw);
  } catch (err) {
    readable(err);
  }
  const max = Math.max(0, afterCount - 1);
  return {
    ...result,
    bestAfterFrameIndex: Math.min(result.bestAfterFrameIndex, max),
    observations: result.observations.filter((o) => o.afterFrameIndex <= max),
  };
}
