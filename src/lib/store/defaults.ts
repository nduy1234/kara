import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";
import type { Settings } from "@/lib/domain/types";

export const DEFAULT_SETTINGS: Settings = {
  providerMode: "auto",
  model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  confidenceThreshold: 0.6,
  inspectionFocus:
    "Interior finishing and MEP rough-in for a multifamily residential building. Pay attention to fire-rated assemblies and life-safety items.",
  maxUploadMb: 100,
};
