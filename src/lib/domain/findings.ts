/**
 * Duplicate findings [defect-detection-evidence 1.8]. Pure: a model may report the same defect twice
 * in one response, and a re-analysis may report a defect that is already a live repair task.
 * Neither should create a second task.
 */
import type { DefectCategory } from "./types";

export interface FindingLike {
  title: string;
  category: DefectCategory;
  confidence: number;
}

/** Category plus the title with case, punctuation, and spacing removed. */
export function findingKey(f: Pick<FindingLike, "title" | "category">): string {
  const title = f.title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents left as combining marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${f.category}|${title}`;
}

export interface DedupeResult<T> {
  unique: T[];
  /** Findings that were dropped, with why. */
  duplicates: Array<{ finding: T; reason: "repeated" | "already_tracked" }>;
}

/**
 * Keep one finding per key. Within the response the most confident copy wins and keeps the first
 * copy's position. A finding whose key matches an existing live task is dropped as already tracked.
 */
export function dedupeFindings<T extends FindingLike>(
  findings: readonly T[],
  existing: ReadonlyArray<Pick<FindingLike, "title" | "category">> = [],
): DedupeResult<T> {
  const tracked = new Set(existing.map(findingKey));
  const best = new Map<string, { index: number; finding: T }>();
  const duplicates: DedupeResult<T>["duplicates"] = [];
  findings.forEach((f, index) => {
    const key = findingKey(f);
    if (tracked.has(key)) {
      duplicates.push({ finding: f, reason: "already_tracked" });
      return;
    }
    const seen = best.get(key);
    if (!seen) best.set(key, { index, finding: f });
    else if (f.confidence > seen.finding.confidence) {
      duplicates.push({ finding: seen.finding, reason: "repeated" });
      best.set(key, { index: seen.index, finding: f });
    } else duplicates.push({ finding: f, reason: "repeated" });
  });
  const unique = [...best.values()].sort((a, b) => a.index - b.index).map((x) => x.finding);
  return { unique, duplicates };
}
