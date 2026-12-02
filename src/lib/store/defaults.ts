import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/models";
import type { Settings } from "@/lib/domain/types";

/** MAX_UPLOAD_MB sets the default video limit for a new database (1–1024, default 100). */
function uploadLimit(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 1024 ? n : 100;
}

export const DEFAULT_SETTINGS: Settings = {
  providerMode: "auto",
  model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  confidenceThreshold: 0.6,
  inspectionFocus:
    "Interior finishing and MEP rough-in for a multifamily residential building. Pay attention to fire-rated assemblies and life-safety items.",
  maxUploadMb: uploadLimit(process.env.MAX_UPLOAD_MB),
};
