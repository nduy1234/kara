import "server-only";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import { demoAnalysis } from "./demo-inspection";
import { demoVerification } from "./demo-verification";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";

/**
 * Demo mode. Does NOT look at image content and calls no external service.
 * The rules live in pure modules (demo-inspection.ts, demo-verification.ts) so they can be
 * unit tested; this class only adds a short delay so the UI progress states are visible.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoProvider implements AIProvider {
  readonly name = "demo" as const;
  readonly model = "demo-v2";
  readonly isRealAI = false;

  async analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult> {
    await sleep(1200);
    return demoAnalysis(input);
  }

  async verifyRepair(input: VerifyInput): Promise<VerificationResult> {
    await sleep(900);
    return demoVerification(input);
  }
}
