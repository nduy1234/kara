import Link from "next/link";
import { Download } from "lucide-react";
import { FilterBar } from "@/components/defects/filter-bar";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { PunchTable, type PunchRow, type SortKey } from "@/components/punch-list/punch-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { DEFECT_STATUS_LABEL, OPEN_STATUSES } from "@/lib/domain/status";
import { countWord } from "@/lib/phantom";
import { listProjects } from "@/lib/services/contractors";
import { listDefects } from "@/lib/services/defects";
import { first, parseDefectFilter, type RawSearchParams } from "@/lib/search-params";
import { nextAction } from "@/lib/domain/coordinator";
import { cn, isOverdue } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Punch List" };

const SORTS: SortKey[] = ["item", "priority", "status", "assignee", "due", "action"];

export default async function PunchListPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const filter = parseDefectFilter(sp);
  const sortParam = first(sp.sort);
  const initialSort = SORTS.find((s) => s === sortParam) ?? "priority";
  const [defects, allDefects, projects] = await Promise.all([
    listDefects(filter),
    listDefects({ projectId: filter.projectId }),
    listProjects(),
  ]);
  const qs = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => Boolean(e[1]))).toString();

  const today = new Date().toISOString().slice(0, 10);
  const rows: PunchRow[] = defects.map((d) => ({
    id: d.id,
    title: d.title,
    project: d.project?.name ?? "—",
    location: d.location,
    severity: d.severity,
    priority: d.priority,
    status: d.status,
    contractor: d.contractor?.company ?? null,
    trade: d.contractor?.trade ?? null,
    suggestedTrade: d.suggestedTrade,
    suggestedContractor: d.suggestedContractor?.company ?? null,
    nextAction: nextAction(d, {
      today,
      contractorName: d.contractor?.company ?? null,
      suggestedName: d.suggestedContractor?.company ?? null,
    }),
    notes: d.notes.length,
    dueDate: d.dueDate,
    timestampSec: d.timestampSec,
    confidence: d.confidence,
    evidenceImage: d.evidenceImage ?? null,
  }));

  const open = allDefects.filter((d) => OPEN_STATUSES.includes(d.status));
  const overdue = open.filter((d) => isOverdue(d.dueDate)).length;
  const unassigned = open.filter((d) =>
    ["detected", "awaiting_review", "requires_human_review"].includes(d.status),
  ).length;
  const chips = (
    [
      "awaiting_review",
      "requires_human_review",
      "assigned",
      "in_progress",
      "repair_submitted",
      "verification_pending",
      "unresolved",
      "visually_verified",
    ] as const
  ).map((s) => ({
    status: s,
    count: allDefects.filter((d) => d.status === s).length,
  }));
  const chipHref = (status?: string) => {
    const p = new URLSearchParams();
    if (status) p.set("status", status);
    if (filter.projectId) p.set("projectId", filter.projectId);
    const s = p.toString();
    return s ? `/punch-list?${s}` : "/punch-list";
  };

  return (
    <>
      <PageHeader
        eyebrow="Punch list management"
        title="Punch list"
        description="Every detected defect becomes a repair task with evidence, priority, a suggested trade, and a next action. Dismissed tasks are hidden."
        actions={
          <a href={`/api/punch-list/export${qs ? `?${qs}` : ""}`} className={buttonClass("secondary")}>
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />

      {open.length > 0 && (
        <PhantomCallout
          compact
          className="mb-5"
          message={{
            mood: overdue ? "alert" : unassigned ? "idle" : "happy",
            title: overdue
              ? `${countWord(overdue, "item")} ${overdue === 1 ? "is" : "are"} overdue. They will not fix themselves.`
              : unassigned
                ? `${countWord(unassigned, "task")} waiting for your review.`
                : "Every open item has an owner. Nicely haunted.",
            body: overdue
              ? "Sort by deadline to see the oldest first, then nudge the contractor."
              : unassigned
                ? "I suggested a trade, contractor, and due date for each. Approve them on the task or in the coordinator."
                : "Watch the deadlines and verify repairs as they come in.",
            steps: overdue
              ? [
                  {
                    label: "Sort by deadline",
                    href: `/punch-list?sort=due${filter.projectId ? `&projectId=${filter.projectId}` : ""}`,
                  },
                  { label: "Open coordinator", href: "/coordinator" },
                ]
              : unassigned
                ? [{ label: "Review suggestions", href: "/coordinator" }]
                : [],
          }}
        />
      )}

      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        <Link
          href={chipHref()}
          aria-current={!filter.status ? "page" : undefined}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition-colors",
            !filter.status
              ? "bg-volt-500 text-white ring-volt-400"
              : "bg-white/[0.03] text-slate-300 ring-line hover:text-white",
          )}
        >
          All <span className="opacity-70 tabular-nums">{allDefects.length}</span>
        </Link>
        {chips.map((c) => (
          <Link
            key={c.status}
            href={chipHref(c.status)}
            aria-current={filter.status === c.status ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition-colors",
              filter.status === c.status
                ? "bg-volt-500 text-white ring-volt-400"
                : "bg-white/[0.03] text-slate-300 ring-line hover:text-white",
            )}
          >
            {DEFECT_STATUS_LABEL[c.status]} <span className="opacity-70 tabular-nums">{c.count}</span>
          </Link>
        ))}
      </nav>

      <div className="mb-5">
        <FilterBar action="/punch-list" projects={projects} values={filter} extra={{ sort: sortParam }} />
      </div>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            mood="happy"
            title="Punch list is clear."
            description="No items match the current filters. Not a single ghost in sight."
          />
        ) : (
          <PunchTable key={initialSort} rows={rows} initialSort={initialSort} />
        )}
      </Card>
    </>
  );
}
