"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Search } from "lucide-react";
import { PriorityBadge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import type { DefectStatus, Priority, Severity } from "@/lib/domain/types";
import { cn, formatDate, formatTimestamp } from "@/lib/utils";
import { evidencePath } from "@/lib/media";

export interface PunchRow {
  id: string;
  title: string;
  project: string;
  location: string;
  severity: Severity;
  priority: Priority;
  status: DefectStatus;
  contractor: string | null;
  trade: string | null;
  suggestedTrade: string;
  suggestedContractor: string | null;
  nextAction: { label: string; kind: string };
  notes: number;
  dueDate: string | null;
  timestampSec: number;
  confidence: number;
  evidenceImage: string | null;
}

export type SortKey = "item" | "priority" | "status" | "assignee" | "due" | "action";

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, major: 1, minor: 2 };
const STATUS_RANK: Record<DefectStatus, number> = {
  requires_human_review: 0,
  detected: 1,
  awaiting_review: 2,
  unresolved: 3,
  assigned: 4,
  in_progress: 5,
  repair_submitted: 6,
  verification_pending: 7,
  visually_verified: 8,
  dismissed: 9,
};
const ACTION_RANK: Record<string, number> = {
  follow_up: 0,
  decide: 1,
  send_back: 2,
  verify: 3,
  approve_assign: 4,
  review: 5,
  wait: 6,
  none: 7,
};
const ACTION_TONE: Record<string, string> = {
  follow_up: "text-rose-300",
  decide: "text-orange-300",
  send_back: "text-rose-300",
  verify: "text-cyan-300",
  approve_assign: "text-indigo-300",
  review: "text-indigo-300",
  wait: "text-slate-400",
  none: "text-slate-500",
};

function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

function Deadline({ date, done }: { date: string | null; done: boolean }) {
  if (!date) return <span className="text-slate-500">No due date</span>;
  const today = new Date().toISOString().slice(0, 10);
  const d = daysUntil(date, today);
  const rel =
    d === 0 ? "Due today" : d > 0 ? `Due in ${d} day${d === 1 ? "" : "s"}` : `${-d} day${d === -1 ? "" : "s"} overdue`;
  return (
    <span className="block">
      <span
        className={cn(
          "block tabular-nums",
          !done && d < 0 ? "font-semibold text-rose-300" : !done && d <= 2 ? "text-amber-300" : "text-slate-200",
        )}
      >
        {done ? formatDate(date) : rel}
      </span>
      {!done && <span className="text-[11px] text-slate-500">{formatDate(date)}</span>}
    </span>
  );
}

/** Sortable, searchable punch list [punch-list-coordination 1]. */
export function PunchTable({ rows, initialSort = "priority" }: { rows: PunchRow[]; initialSort?: SortKey }) {
  const [sort, setSort] = useState<SortKey>(initialSort);
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [q, setQ] = useState("");

  const sorted = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? rows.filter((r) =>
          [
            r.title,
            r.location,
            r.project,
            r.contractor ?? "",
            r.trade ?? "",
            r.suggestedTrade,
            r.nextAction.label,
          ].some((s) => s.toLowerCase().includes(needle)),
        )
      : rows;
    const cmp: Record<SortKey, (a: PunchRow, b: PunchRow) => number> = {
      item: (a, b) => a.title.localeCompare(b.title),
      priority: (a, b) => a.priority - b.priority || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
      status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
      assignee: (a, b) => (a.contractor ?? "~").localeCompare(b.contractor ?? "~"),
      due: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
      action: (a, b) => (ACTION_RANK[a.nextAction.kind] ?? 9) - (ACTION_RANK[b.nextAction.kind] ?? 9),
    };
    const f = cmp[sort];
    return [...filtered].sort(
      (a, b) => (dir === "asc" ? f(a, b) : f(b, a)) || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
    );
  }, [rows, sort, dir, q]);

  function toggle(key: SortKey) {
    if (sort === key) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(key);
      setDir("asc");
    }
  }

  const header = (key: SortKey, label: string, className?: string) => {
    const activeSort = sort === key;
    const Icon = !activeSort ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={activeSort ? (dir === "asc" ? "ascending" : "descending") : "none"}
        className={cn("px-3 py-2.5 font-medium", className)}
      >
        <button
          type="button"
          onClick={() => toggle(key)}
          className={cn("inline-flex items-center gap-1 rounded hover:text-white", activeSort && "text-volt-200")}
        >
          {label}
          <Icon className="size-3" aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search items, locations, contractors"
            aria-label="Search punch list"
            className="pl-9"
          />
        </div>
        <p className="text-xs text-slate-400" aria-live="polite">
          {sorted.length} of {rows.length} item{rows.length === 1 ? "" : "s"}
        </p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="text-[11px] tracking-wide text-slate-400 uppercase">
            <tr className="border-b border-line">
              {header("item", "Repair task", "pl-5")}
              {header("priority", "Priority")}
              {header("status", "Status")}
              {header("assignee", "Assignee")}
              {header("due", "Deadline")}
              {header("action", "Next action")}
              <th scope="col" className="w-10 px-3 py-2.5">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sorted.map((r) => (
              <tr key={r.id} className="group transition-colors hover:bg-white/[0.03]">
                <td className="py-3 pr-3 pl-5">
                  <div className="flex items-center gap-3">
                    <span className="relative hidden aspect-video w-16 shrink-0 overflow-hidden rounded-md bg-ink-800 ring-1 ring-line sm:block">
                      {r.evidenceImage && (
                        <img
                          src={evidencePath(r.evidenceImage)}
                          alt=""
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      )}
                      <span className="absolute right-0.5 bottom-0.5 rounded bg-ink-950/85 px-1 font-mono text-[9px] text-white">
                        {formatTimestamp(r.timestampSec)}
                      </span>
                    </span>
                    <div className="min-w-0 max-w-[26rem]">
                      <Link
                        href={`/defects/${r.id}`}
                        className="line-clamp-1 font-medium text-white hover:text-volt-200"
                      >
                        {r.title}
                      </Link>
                      <p className="truncate text-xs text-slate-400" title={`${r.project} · ${r.location}`}>
                        {r.project} · {r.location || "No location"}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className="flex flex-col items-start gap-1">
                    <PriorityBadge priority={r.priority} />
                    <SeverityBadge severity={r.severity} />
                  </span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-3">
                  {r.contractor ? (
                    <span className="block whitespace-nowrap">
                      <span className="block text-slate-100">{r.contractor}</span>
                      <span className="text-[11px] text-slate-500">{r.trade}</span>
                    </span>
                  ) : (
                    <span className="block whitespace-nowrap">
                      <span className="block text-xs text-slate-300">
                        {r.suggestedContractor ? `Suggested: ${r.suggestedContractor}` : "No match on file"}
                      </span>
                      <span className="text-[11px] text-slate-500">{r.suggestedTrade}</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">
                  <Deadline date={r.dueDate} done={r.status === "visually_verified"} />
                </td>
                <td className="px-3 py-3 text-xs">
                  <Link
                    href={r.nextAction.kind === "verify" ? `/verification?defect=${r.id}` : `/defects/${r.id}`}
                    className={cn("font-medium hover:underline", ACTION_TONE[r.nextAction.kind])}
                  >
                    {r.nextAction.label}
                  </Link>
                  {r.notes > 0 && (
                    <span className="block text-[11px] text-slate-500">
                      {r.notes} note{r.notes === 1 ? "" : "s"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <Link
                    href={`/defects/${r.id}`}
                    aria-label={`Open ${r.title}`}
                    className="text-slate-500 group-hover:text-volt-300"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-400">
                  No items match “{q}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
