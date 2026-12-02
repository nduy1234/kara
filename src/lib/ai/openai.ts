import "server-only";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import type { FrameData } from "@/lib/files";
import { inspectionPrompt } from "./inspection-prompt";
import { parseModelJson } from "./json";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";
import { validateAnalysis, validateVerification } from "./validate";
import { verificationPrompt } from "./verification-prompt";

type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail: "auto" } };

const image = (f: FrameData): ContentPart => ({
  type: "image_url",
  image_url: { url: `data:${f.mimeType};base64,${f.data.toString("base64")}`, detail: "auto" },
});

const TIMEOUT_MS = 180_000;

/**
 * Any OpenAI-compatible Chat Completions endpoint with vision support
 * (OpenAI, Azure OpenAI proxies, OpenRouter, vLLM, Ollama). Plain `fetch`, no SDK.
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly name = "openai" as const;
  readonly isRealAI = true;
  readonly model: string;
  private readonly apiKey: string | null;
  private readonly baseUrl: string;

  constructor(opts: { apiKey: string | null; baseUrl: string; model: string }) {
    this.apiKey = opts.apiKey;
    this.baseUrl = opts.baseUrl;
    this.model = opts.model;
  }

  async analyzeInspection(input: AnalyzeInput): Promise<AnalysisResult> {
    const content: ContentPart[] = [
      { type: "text", text: inspectionPrompt({ ...input, frameCount: input.frames.length }) },
    ];
    for (const f of input.frames)
      content.push({ type: "text", text: `Frame ${f.index} at ${f.timestampSec.toFixed(1)}s` }, image(f));
    return validateAnalysis(await this.complete(content), input.frames.length);
  }

  async verifyRepair(input: VerifyInput): Promise<VerificationResult> {
    const content: ContentPart[] = [
      { type: "text", text: verificationPrompt(input.defect, Boolean(input.before), input.after.length) },
    ];
    if (input.before) content.push({ type: "text", text: "BEFORE" }, image(input.before));
    input.after.forEach((f, i) => content.push({ type: "text", text: `AFTER ${i}` }, image(f)));
    return validateVerification(await this.complete(content), input.after.length);
  }

  private async complete(content: ContentPart[]): Promise<unknown> {
    if (!this.apiKey) throw new Error("OPENAI_API_KEY is not configured.");
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // Surface the provider's error message, never the request (which holds the key header).
      const detail = await res
        .json()
        .then((b: { error?: { message?: string } }) => b?.error?.message)
        .catch(() => null);
      throw new Error(
        `OpenAI-compatible API returned ${res.status}${detail ? `: ${String(detail).slice(0, 200)}` : ""}`,
      );
    }
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> };
    const text = body.choices?.[0]?.message?.content;
    if (!text) throw new Error("OpenAI-compatible API returned an empty response.");
    return parseModelJson(text, "OpenAI-compatible API");
  }
}
