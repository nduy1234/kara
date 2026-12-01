import "server-only";
import path from "node:path";

/** Server-only environment access. Never import this from client components. */
export const env = {
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  // turbopackIgnore stops the bundler from tracing the whole project for this runtime path.
  dataDir: path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR?.trim() || ".data"),
};

export const uploadsDir = path.join(env.dataDir, "uploads");
export const dbPath = path.join(env.dataDir, "db.json");
