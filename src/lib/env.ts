import "server-only";
import path from "node:path";

/** Accept https endpoints, or plain http only for local model servers. */
function safeBaseUrl(raw: string | undefined): string {
  const fallback = "https://api.openai.com/v1";
  if (!raw?.trim()) return fallback;
  try {
    const u = new URL(raw.trim());
    const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && local)) return u.toString().replace(/\/$/, "");
  } catch {
    // fall through
  }
  console.warn("[env] OPENAI_BASE_URL must be https (or http://localhost); using the default.");
  return fallback;
}

/** Server-only environment access. Never import this from client components. */
export const env = {
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || null,
  openaiBaseUrl: safeBaseUrl(process.env.OPENAI_BASE_URL),
  openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  // turbopackIgnore stops the bundler from tracing the whole project for this runtime path.
  dataDir: path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR?.trim() || ".data"),
};

export const uploadsDir = path.join(env.dataDir, "uploads");
export const dbPath = path.join(env.dataDir, "db.json");
