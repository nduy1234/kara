/** Remove the API key, and anything shaped like one, from text that came back from the provider. */
export function redactSecrets(text: string, apiKey: string | null): string {
  let out = apiKey ? text.split(apiKey).join("[redacted]") : text;
  out = out
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{8,}/g, "[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer [redacted]");
  return out;
}

/** Strip code fences and parse JSON from a model response. Shared by every real provider. */
export function parseModelJson(text: string, provider: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Some models wrap JSON in prose; take the outermost object.
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
    throw new Error(`${provider} returned output that is not valid JSON.`);
  }
}
