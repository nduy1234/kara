import "server-only";
import { z } from "zod";
import type { ChainCheck } from "@/lib/domain/journal";
import { DEFECT_STATUSES, JOURNAL_KINDS, type AuditEvent, type JournalKind } from "@/lib/domain/types";
import { checkChain } from "@/lib/store/journal-chain";
import { readDb } from "@/lib/store/json-store";
import { csvRows } from "@/lib/csv";

const id = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const JournalFilterSchema = z.object({
  projectId: id.optional(),
  inspectionId: id.optional(),
  defectId: id.optional(),
  contractorId: id.optional(),
  kind: z.enum(JOURNAL_KINDS).optional(),
  status: z.enum(DEFECT_STATUSES).optional(),
  from: day.optional(),
  to: day.optional(),
  q: z.string().trim().max(100).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  limit: z.coerce.number().int().min(1).max(5000).default(200),
});
export type JournalFilter = z.infer<typeof JournalFilterSchema>;

/** Parse filters from a URL or page search params, ignoring invalid values one field at a time. */
export function parseJournalFilter(
  get: (key: string) => string | undefined,
  defaults: Partial<JournalFilter> = {},
): JournalFilter {
  const out: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(JournalFilterSchema.shape) as Array<keyof JournalFilter>) {
    const raw = get(key);
    if (raw === undefined || raw === "") continue;
    const parsed = JournalFilterSchema.shape[key].safeParse(raw);
    if (parsed.success) out[key] = parsed.data;
  }
  return JournalFilterSchema.parse(out);
}

export interface JournalPage {
  events: AuditEvent[];
  /** Events matching every filter (before the limit). */
  matched: number;
  total: number;
  /** Per-kind counts over events matching every filter except `kind`. */
  counts: Record<JournalKind, number>;
  integrity: ChainCheck;
}

/** Filter the journal [audit-journal-history 6]. Read-only. */
export async function queryJournal(f: JournalFilter): Promise<JournalPage> {
  const db = await readDb();
  const statusOf = new Map(db.defects.map((d) => [d.id, d.status]));
  const needle = f.q?.toLowerCase();
  const base = db.audit.filter(
    (e) =>
      (!f.projectId || e.projectId === f.projectId) &&
      (!f.inspectionId || e.inspectionId === f.inspectionId) &&
      (!f.defectId || e.defectId === f.defectId) &&
      (!f.contractorId || e.contractorId === f.contractorId) &&
      (!f.status || (e.defectId !== null && statusOf.get(e.defectId) === f.status)) &&
      (!f.from || e.at.slice(0, 10) >= f.from) &&
      (!f.to || e.at.slice(0, 10) <= f.to) &&
      (!needle || e.message.toLowerCase().includes(needle) || e.actor.toLowerCase().includes(needle)),
  );
  const counts = Object.fromEntries(JOURNAL_KINDS.map((k) => [k, 0])) as Record<JournalKind, number>;
  for (const e of base) counts[e.kind]++;
  const matchedEvents = f.kind ? base.filter((e) => e.kind === f.kind) : base;
  const ordered = f.order === "asc" ? matchedEvents : [...matchedEvents].reverse();
  return {
    events: ordered.slice(0, f.limit),
    matched: matchedEvents.length,
    total: db.audit.length,
    counts,
    integrity: checkChain(db.audit),
  };
}

export async function journalIntegrity(): Promise<ChainCheck> {
  const db = await readDb();
  return checkChain(db.audit);
}

/** CSV of the filtered journal, including hashes so rows can be checked against the chain. */
export async function journalCsv(f: JournalFilter): Promise<string> {
  const { events } = await queryJournal({ ...f, limit: 5000 });
  const db = await readDb();
  const project = new Map(db.projects.map((p) => [p.id, p.name]));
  const contractor = new Map(db.contractors.map((c) => [c.id, c.company]));
  const task = new Map(db.defects.map((d) => [d.id, d.title]));
  return csvRows([
    [
      "Seq",
      "Time (UTC)",
      "Category",
      "Action",
      "Actor",
      "Project",
      "Inspection ID",
      "Task",
      "Contractor",
      "Message",
      "Evidence",
      "Previous hash",
      "Hash",
    ],
    ...events.map((e) => [
      e.seq,
      e.at,
      e.kind,
      e.action,
      e.actor,
      e.projectId ? (project.get(e.projectId) ?? e.projectId) : "",
      e.inspectionId ?? "",
      e.defectId ? (task.get(e.defectId) ?? e.defectId) : "",
      e.contractorId ? (contractor.get(e.contractorId) ?? e.contractorId) : "",
      e.message,
      e.media.map((m) => `${m.label}: ${m.fileName}${m.sha256 ? ` (${m.sha256})` : ""}`).join(" | "),
      e.prevHash,
      e.hash,
    ]),
  ]);
}

/** Names for links in the timeline. */
export async function timelineLookups() {
  const db = await readDb();
  return {
    projects: new Map(db.projects.map((p) => [p.id, p.name])),
    inspections: new Map(db.inspections.map((i) => [i.id, i.title])),
    tasks: new Map(db.defects.map((d) => [d.id, { title: d.title, status: d.status }])),
    contractors: new Map(db.contractors.map((c) => [c.id, c.company])),
  };
}

export async function journalFilterOptions() {
  const db = await readDb();
  return {
    projects: db.projects.map((p) => ({ id: p.id, name: p.name })),
    tasks: db.defects.filter((d) => !d.supersededAt).map((d) => ({ id: d.id, title: d.title, projectId: d.projectId })),
    contractors: db.contractors.map((c) => ({ id: c.id, name: c.company })),
  };
}
