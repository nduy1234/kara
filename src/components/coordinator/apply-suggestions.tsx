"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleCheck, LoaderCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface SuggestionRow {
  id: string;
  title: string;
  detail: string;
}

/**
 * Select coordinator suggestions, review them, and apply only after an explicit confirmation
 * [repair-coordination 5.2]. Nothing is pre-selected.
 */
export function ApplySuggestions({
  kind,
  rows,
  confirmLabel,
  emptyText,
}: {
  kind: "assign" | "priority";
  rows: SuggestionRow[];
  confirmLabel: string;
  emptyText: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ applied: string[]; skipped: Array<{ id: string; reason: string }> }>(
        "/api/coordinator/apply",
        jsonInit("POST", { defectIds: [...selected], kind }),
      );
      toast({
        kind: r.applied.length ? "success" : "info",
        title: `Applied ${r.applied.length} suggestion${r.applied.length === 1 ? "" : "s"}`,
        body: r.skipped.length
          ? `${r.skipped.length} skipped: ${r.skipped.map((s) => s.reason).join("; ")}`
          : "Each change is recorded in the audit journal.",
      });
      setSelected(new Set());
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply suggestions.");
    } finally {
      setBusy(false);
    }
  }

  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-slate-400">{emptyText}</p>;
  const chosen = rows.filter((r) => selected.has(r.id));

  return (
    <div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-5 py-3">
            <input
              id={`sel-${kind}-${r.id}`}
              type="checkbox"
              checked={selected.has(r.id)}
              onChange={() => toggle(r.id)}
              className="mt-1 size-4 shrink-0 rounded border-line-strong accent-volt-500"
              disabled={confirming}
            />
            <label htmlFor={`sel-${kind}-${r.id}`} className="min-w-0 flex-1 cursor-pointer">
              <span className="block text-sm font-medium text-white">{r.title}</span>
              <span className="block text-xs text-slate-400">{r.detail}</span>
            </label>
            <Link href={`/defects/${r.id}`} className="shrink-0 text-xs font-medium text-volt-300 hover:text-volt-200">
              Open
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-5 py-3">
        {!confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSelected(new Set(rows.map((r) => r.id)))}
              disabled={selected.size === rows.length}
            >
              Select all
            </Button>
            <Button size="sm" disabled={selected.size === 0} onClick={() => setConfirming(true)}>
              Review {selected.size || ""} selected
            </Button>
          </div>
        ) : (
          <div
            className={cn("space-y-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-3")}
            role="alertdialog"
            aria-label="Confirm suggestions"
          >
            <p className="flex items-start gap-2 text-sm text-amber-100">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
              {kind === "assign"
                ? "You are about to assign these tasks to the contractors listed. This only updates PhantomInspect. No one is notified and no contract is created."
                : "You are about to change the priority of these tasks."}
            </p>
            <ul className="list-disc space-y-0.5 pl-6 text-xs text-slate-200">
              {chosen.map((r) => (
                <li key={r.id}>
                  {r.title}: {r.detail}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button size="sm" onClick={apply} disabled={busy}>
                {busy ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <CircleCheck className="size-3.5" aria-hidden />
                )}
                {confirmLabel}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
            <FormError message={error} />
          </div>
        )}
      </div>
    </div>
  );
}
