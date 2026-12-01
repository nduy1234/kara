import "server-only";
import { env } from "@/lib/env";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import type { Defect, ProviderName, Settings } from "@/lib/domain/types";
import type { StoredVideo } from "@/lib/files";
import { DemoProvider } from "./demo";
import { GeminiProvider } from "./gemini";

export interface AnalyzeInput {
  video: StoredVideo;
  title: string;
  location: string;
  focus: string;
}

export interface VerifyInput {
  video: StoredVideo;
  defect: Defect;
}

export interface AIProvider {
  readonly name: ProviderName;
  readonly model: string;
  analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult>;
  verifyRepair(input: VerifyInput): Promise<VerificationResult>;
}

export interface ProviderStatus {
  active: ProviderName;
  model: string;
  apiKeyConfigured: boolean;
  reason: string;
}

/** Decide which provider to use [video-inspection-workflow 5.1–5.3]. */
export function providerStatus(settings: Settings): ProviderStatus {
  const apiKeyConfigured = Boolean(env.geminiApiKey);
  if (settings.providerMode === "mock") {
    return { active: "demo", model: "demo-v1", apiKeyConfigured, reason: "Demo mode selected in Settings." };
  }
  if (apiKeyConfigured) {
    return { active: "gemini", model: settings.model, apiKeyConfigured, reason: "GEMINI_API_KEY is configured." };
  }
  if (settings.providerMode === "gemini") {
    return {
      active: "gemini",
      model: settings.model,
      apiKeyConfigured,
      reason: "Gemini selected but GEMINI_API_KEY is missing. Analysis will fail until it is set.",
    };
  }
  return { active: "demo", model: "demo-v1", apiKeyConfigured, reason: "No GEMINI_API_KEY set, using demo AI." };
}

export function resolveProvider(settings: Settings): AIProvider {
  const status = providerStatus(settings);
  if (status.active === "gemini") {
    return new GeminiProvider(env.geminiApiKey, status.model);
  }
  return new DemoProvider();
}
