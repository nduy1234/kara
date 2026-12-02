import "server-only";
import { env } from "@/lib/env";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import type { Defect, ProviderName, Settings } from "@/lib/domain/types";
import type { FrameData } from "@/lib/files";
import { HttpError } from "@/lib/http";
import { DemoProvider } from "./demo";
import { resolveGeminiModel } from "./models";
import { GeminiProvider } from "./gemini";
import { OpenAICompatibleProvider } from "./openai";

export interface AnalyzeInput {
  /** Representative frames from the walkthrough, in time order. */
  frames: FrameData[];
  title: string;
  location: string;
  focus: string;
  durationSec: number | null;
}

export interface VerifyInput {
  defect: Defect;
  /** The original evidence frame, when available. */
  before: FrameData | null;
  /** Follow-up evidence frames (from a video or uploaded images). Empty for seeded sample evidence. */
  after: FrameData[];
  /** Number of follow-up frames, including seeded sample evidence that has no bytes. */
  afterCount: number;
  /** 1 for the first verification of this task, 2 for the second, … */
  attempt: number;
  /** True when the follow-up is seeded sample evidence (Demo mode only). */
  sample: boolean;
}

/**
 * Provider-independent multimodal contract. Implementations receive images and text,
 * call their vendor API server-side, and return data that must pass the zod schemas.
 */
export interface AIProvider {
  readonly name: ProviderName;
  readonly model: string;
  /** True only for providers that call a real model. Demo mode returns simulated results. */
  readonly isRealAI: boolean;
  analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult>;
  verifyRepair(input: VerifyInput): Promise<VerificationResult>;
}

export interface ProviderStatus {
  active: ProviderName;
  model: string;
  isRealAI: boolean;
  /** Whether the active provider has the credentials it needs. */
  apiKeyConfigured: boolean;
  keys: { gemini: boolean; openai: boolean };
  /** Host of the OpenAI-compatible endpoint (never includes credentials). */
  openaiHost: string;
  reason: string;
}

/** Decide which provider to use [video-inspection-workflow 5]. */
export function providerStatus(settings: Settings): ProviderStatus {
  const keys = { gemini: Boolean(env.geminiApiKey), openai: Boolean(env.openaiApiKey) };
  const openaiHost = new URL(env.openaiBaseUrl).host;
  const base = { keys, openaiHost };
  const geminiModel = resolveGeminiModel(settings.model);
  const gemini = { ...base, active: "gemini" as const, model: geminiModel.model, isRealAI: true };
  const retiredNote = geminiModel.replaced
    ? ` ${geminiModel.replaced} was retired by Google on 1 Dec 2026, so ${geminiModel.model} is used instead.`
    : "";
  const openai = { ...base, active: "openai" as const, model: settings.openaiModel, isRealAI: true };
  const demo = { ...base, active: "demo" as const, model: "demo-v2", isRealAI: false, apiKeyConfigured: true };

  switch (settings.providerMode) {
    case "mock":
      return { ...demo, reason: "Demo mode selected in Settings. Results are simulated and are not AI analysis." };
    case "gemini":
      return keys.gemini
        ? {
            ...gemini,
            apiKeyConfigured: true,
            reason: `Gemini selected and GEMINI_API_KEY is configured.${retiredNote}`,
          }
        : {
            ...gemini,
            apiKeyConfigured: false,
            reason: "Gemini selected but GEMINI_API_KEY is missing. Analysis will fail until it is set.",
          };
    case "openai":
      return keys.openai
        ? { ...openai, apiKeyConfigured: true, reason: `OpenAI-compatible provider at ${openaiHost} is configured.` }
        : {
            ...openai,
            apiKeyConfigured: false,
            reason:
              "OpenAI-compatible provider selected but OPENAI_API_KEY is missing. Analysis will fail until it is set.",
          };
    case "auto":
      if (keys.gemini)
        return {
          ...gemini,
          apiKeyConfigured: true,
          reason: `Auto: using Gemini because GEMINI_API_KEY is configured.${retiredNote}`,
        };
      if (keys.openai)
        return {
          ...openai,
          apiKeyConfigured: true,
          reason: `Auto: using the OpenAI-compatible provider at ${openaiHost}.`,
        };
      return {
        ...demo,
        reason: "Auto: no AI credentials are configured, so PhantomInspect runs in Demo mode with simulated results.",
      };
  }
}

/**
 * Refuse to start an analysis or verification when the selected provider has no credentials
 * [video-inspection-workflow 5.4, 5.7]. 503 tells the client it is a server setup problem, not bad input.
 */
export function assertProviderReady(settings: Settings): void {
  const status = providerStatus(settings);
  if (!status.apiKeyConfigured) {
    throw new HttpError(
      503,
      `${status.reason} Set the key in the server environment and restart, or choose Demo mode in Settings.`,
    );
  }
}

export function resolveProvider(settings: Settings): AIProvider {
  const status = providerStatus(settings);
  switch (status.active) {
    case "gemini":
      return new GeminiProvider(env.geminiApiKey, status.model, env.aiTimeoutMs);
    case "openai":
      return new OpenAICompatibleProvider({
        apiKey: env.openaiApiKey,
        baseUrl: env.openaiBaseUrl,
        model: status.model,
        timeoutMs: env.aiTimeoutMs,
      });
    case "demo":
      return new DemoProvider();
  }
}

/** Display name for audit actors and labels. */
export function providerActor(p: Pick<AIProvider, "name" | "model">): string {
  return p.name === "demo" ? "Demo mode" : `AI (${p.model})`;
}
