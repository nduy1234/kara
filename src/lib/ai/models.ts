/**
 * Model names. Pure and client-safe.
 *
 * Google shut down gemini-2.5-flash and gemini-2.5-pro on the Gemini API on 1 December 2026 and
 * recommends gemini-3.8-flash (https://ai.google.dev/gemini-api/docs/deprecations). Databases created
 * earlier still store the old name in Settings, so retired names are mapped to the replacement and
 * the provider status says so.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

const RETIRED_GEMINI: Record<string, string> = {
  "gemini-2.5-flash": DEFAULT_GEMINI_MODEL,
  "gemini-2.5-pro": DEFAULT_GEMINI_MODEL,
  "gemini-2.5-flash-lite": DEFAULT_GEMINI_MODEL,
  "gemini-2.0-flash": DEFAULT_GEMINI_MODEL,
  "gemini-2.0-flash-lite": DEFAULT_GEMINI_MODEL,
  "gemini-1.5-flash": DEFAULT_GEMINI_MODEL,
  "gemini-1.5-pro": DEFAULT_GEMINI_MODEL,
};

/** The Gemini model to call for a configured name, and the retired name it replaced, if any. */
export function resolveGeminiModel(configured: string): { model: string; replaced: string | null } {
  const name = configured.trim().replace(/^models\//, "");
  const replacement = RETIRED_GEMINI[name];
  return replacement ? { model: replacement, replaced: name } : { model: configured, replaced: null };
}

/** Gemini 3 and later are tuned for the default temperature; only older models get a low one. */
export function geminiTemperature(model: string): number | undefined {
  return /^(models\/)?gemini-(1|2)\./.test(model) ? 0.2 : undefined;
}
