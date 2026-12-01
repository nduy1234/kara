import type { Settings } from "@/lib/domain/types";

export const DEFAULT_SETTINGS: Settings = {
  providerMode: "auto",
  model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  confidenceThreshold: 0.6,
  inspectionFocus:
    "Interior finishing and MEP rough-in for a multifamily residential building. Pay attention to fire-rated assemblies and life-safety items.",
  maxUploadMb: 100,
};
