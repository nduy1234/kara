import "server-only";
import { GoogleGenAI, createPartFromUri, createUserContent } from "@google/genai";
import {
  AnalysisResultSchema,
  VerificationResultSchema,
  type AnalysisResult,
  type VerificationResult,
} from "@/lib/domain/schemas";
import type { StoredVideo } from "@/lib/files";
import { inspectionPrompt, verificationPrompt } from "./prompts";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";

const POLL_INTERVAL_MS = 3000;
const MAX_WAIT_MS = 4 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  private readonly client: GoogleGenAI | null;

  constructor(
    apiKey: string | null,
    readonly model: string,
  ) {
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  async analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult> {
    const raw = await this.generate(input.video, inspectionPrompt(input));
    return AnalysisResultSchema.parse(raw);
  }

  async verifyRepair(input: VerifyInput): Promise<VerificationResult> {
    const raw = await this.generate(input.video, verificationPrompt(input.defect));
    return VerificationResultSchema.parse(raw);
  }

  /** Upload the video, wait until Gemini has processed it, run the prompt, and return parsed JSON. */
  private async generate(video: StoredVideo, prompt: string): Promise<unknown> {
    if (!this.client) throw new Error("GEMINI_API_KEY is not configured.");
    const ai = this.client;

    let file = await ai.files.upload({ file: video.absolutePath, config: { mimeType: video.mimeType } });
    const started = Date.now();
    while (String(file.state) === "PROCESSING") {
      if (Date.now() - started > MAX_WAIT_MS) throw new Error("Gemini took too long to process the video.");
      await sleep(POLL_INTERVAL_MS);
      file = await ai.files.get({ name: file.name! });
    }
    if (String(file.state) !== "ACTIVE" || !file.uri) {
      throw new Error(`Gemini could not process the video (state: ${String(file.state)}).`);
    }

    try {
      const response = await ai.models.generateContent({
        model: this.model,
        contents: createUserContent([createPartFromUri(file.uri, file.mimeType ?? video.mimeType), prompt]),
        config: { responseMimeType: "application/json", temperature: 0.2 },
      });
      const text = response.text;
      if (!text) throw new Error("Gemini returned an empty response.");
      return parseJson(text);
    } finally {
      if (file.name) await ai.files.delete({ name: file.name }).catch(() => undefined);
    }
  }
}

function parseJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("Gemini returned output that is not valid JSON.");
  }
}
