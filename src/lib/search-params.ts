import { DefectFilterSchema, type DefectFilter } from "@/lib/domain/schemas";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v || undefined;
}

/** Parse defect filters from page search params, ignoring invalid values. */
export function parseDefectFilter(sp: RawSearchParams): DefectFilter {
  const parsed = DefectFilterSchema.safeParse({
    status: first(sp.status),
    severity: first(sp.severity),
    category: first(sp.category),
    projectId: first(sp.projectId),
  });
  return parsed.success ? parsed.data : {};
}
