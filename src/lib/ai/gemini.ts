import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import type { FrameData } from "@/lib/files";
import { inspectionPrompt } from "./inspection-prompt";
import { parseModelJson, redactSecrets } from "./json";
import { geminiTemperature } from "./models";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";
import { validateAnalysis, validateVerification } from "./validate";
import { verificationPrompt } from "./verification-prompt";

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

const image = (f: FrameData): Part => ({ inlineData: { mimeType: f.mimeType, data: f.data.toString("base64") } });

/** Google Gemini via `@google/genai`, sending extracted frames as inline images. */
export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  readonly isRealAI = true;
  private readonly client: GoogleGenAI | null;

  private readonly apiKey: string | null;
  private readonly timeoutMs: number;

  constructor(
    apiKey: string | null,
    readonly model: string,
    timeoutMs = 180_000,
  ) {
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    // Per-request timeout, and one retry for 408/429/5xx responses and dropped connections.
    this.client = apiKey
      ? new GoogleGenAI({ apiKey, httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 2 } } })
      : null;
  }

  async analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult> {
    const parts: Part[] = [{ text: inspectionPrompt({ ...input, frameCount: input.frames.length }) }];
    for (const f of input.frames) parts.push({ text: `Frame ${f.index} at ${f.timestampSec.toFixed(1)}s` }, image(f));
    return validateAnalysis(await this.generate(parts), input.frames.length);
  }

  async verifyRepair(input: VerifyInput): Promise<VerificationResult> {
    const parts: Part[] = [{ text: verificationPrompt(input.defect, Boolean(input.before), input.after.length) }];
    if (input.before) parts.push({ text: "BEFORE" }, image(input.before));
    input.after.forEach((f, i) => parts.push({ text: `AFTER ${i}` }, image(f)));
    return validateVerification(await this.generate(parts), input.after.length);
  }

  private async generate(parts: Part[]): Promise<unknown> {
    if (!this.client) throw new Error("GEMINI_API_KEY is not configured.");
    let response: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: [{ role: "user", parts }],
        config: { responseMimeType: "application/json", temperature: geminiTemperature(this.model) },
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError")
        throw new Error(`Gemini did not respond within ${Math.round(this.timeoutMs / 1000)} s.`);
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Gemini request failed: ${redactSecrets(message, this.apiKey).slice(0, 300)}`);
    }
    const text = response.text;
    if (!text) throw new Error("Gemini returned an empty response.");
    return parseModelJson(text, "Gemini");
  }
}
