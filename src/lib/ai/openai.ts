import "server-only";
import type { AnalysisResult, VerificationResult } from "@/lib/domain/schemas";
import type { FrameData } from "@/lib/files";
import { inspectionPrompt } from "./inspection-prompt";
import { parseModelJson, redactSecrets } from "./json";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";
import { validateAnalysis, validateVerification } from "./validate";
import { verificationPrompt } from "./verification-prompt";

type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail: "auto" } };

const image = (f: FrameData): ContentPart => ({
  type: "image_url",
  image_url: { url: `data:${f.mimeType};base64,${f.data.toString("base64")}`, detail: "auto" },
});

/** Statuses worth one retry: rate limiting and transient server errors. */
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 2;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait before a retry: the provider's Retry-After (capped at 10 s), else 1 s. */
function retryDelayMs(res: Response | null): number {
  const header = Number(res?.headers.get("retry-after"));
  return Number.isFinite(header) && header >= 0 ? Math.min(10, header) * 1000 : 1000;
}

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

  private readonly timeoutMs: number;

  constructor(opts: { apiKey: string | null; baseUrl: string; model: string; timeoutMs?: number }) {
    this.apiKey = opts.apiKey;
    this.baseUrl = opts.baseUrl;
    this.model = opts.model;
    this.timeoutMs = opts.timeoutMs ?? 180_000;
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
    const host = new URL(this.baseUrl).host;
    // Reasoning models reject `temperature`, and some compatible servers reject `response_format`.
    // When the provider names one of these as unsupported, it is dropped and the request is sent again
    // (once per parameter). The prompt already requires JSON, and the result is schema-validated.
    const params: Record<string, unknown> = { temperature: 0.2, response_format: { type: "json_object" } };
    const build = () => JSON.stringify({ model: this.model, ...params, messages: [{ role: "user", content }] });
    let body = build();
    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
          body,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name === "TimeoutError" || name === "AbortError") {
          // Not retried: a second wait of the same length is rarely worth it.
          throw new Error(
            `OpenAI-compatible API at ${host} did not respond within ${Math.round(this.timeoutMs / 1000)} s.`,
          );
        }
        const code = (err as { cause?: { code?: string } }).cause?.code;
        if (attempt < MAX_ATTEMPTS) {
          await sleep(retryDelayMs(null));
          continue;
        }
        throw new Error(`Could not reach the OpenAI-compatible API at ${host}${code ? ` (${code})` : ""}.`);
      }
      if (!res.ok) {
        if (attempt < MAX_ATTEMPTS && RETRYABLE.has(res.status)) {
          await res.body?.cancel().catch(() => undefined);
          await sleep(retryDelayMs(res));
          continue;
        }
        // Surface the provider's error message, never the request (which holds the key header).
        const detail = await res
          .json()
          .then((b: { error?: { message?: string; param?: string } }) => b?.error)
          .catch(() => null)
          .then((e) => {
            const unsupported = Object.keys(params).find(
              (p) =>
                e?.param === p ||
                (e?.message &&
                  new RegExp(`unsupported.*\\b${p}\\b|\\b${p}\\b.*(not supported|unsupported)`, "i").test(e.message)),
            );
            return { message: e?.message ?? null, unsupported };
          });
        if (res.status === 400 && detail.unsupported) {
          delete params[detail.unsupported];
          body = build();
          attempt--; // not a transient failure; do not use up the retry
          continue;
        }
        throw new Error(
          `OpenAI-compatible API returned ${res.status}${detail.message ? `: ${redactSecrets(String(detail.message), this.apiKey).slice(0, 200)}` : ""}`,
        );
      }
      const parsed = (await res.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      } | null;
      if (!parsed) throw new Error("OpenAI-compatible API returned a response that is not JSON.");
      const text = parsed.choices?.[0]?.message?.content;
      if (!text) throw new Error("OpenAI-compatible API returned an empty response.");
      return parseModelJson(text, "OpenAI-compatible API");
    }
  }
}
