"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Lightbulb, X } from "lucide-react";
import { api } from "@/lib/api-client";
import type { CoordinatorPlan } from "@/lib/domain/coordinator";
import { dashboardMessage, routeGuide, type PhantomMessage } from "@/lib/phantom";
import { cn } from "@/lib/utils";
import { Ghost } from "./ghost";

interface DashboardSummary {
  totals: {
    openDefects: number;
    verified: number;
    awaitingVerification: number;
    criticalOpen: number;
    overdue: number;
    inspections: number;
  };
  topCritical: { id: string; title: string; location: string } | null;
}

/**
 * Floating Phantom assistant. It names the single most urgent thing to do next (the top of the
 * repair coordinator's queue), shows how many items need the inspector on its button, and gives
 * page tips. It never acts on its own: every suggestion is a link the inspector follows.
 */
export function PhantomDock() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<CoordinatorPlan | null>(null);
  const [status, setStatus] = useState<PhantomMessage | null>(null);
  const [loadError, setLoadError] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const guide = routeGuide(pathname);

  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api<DashboardSummary>("/api/dashboard")
      .then((d) => !cancelled && setStatus(dashboardMessage({ ...d.totals, topCritical: d.topCritical })))
      .catch(() => !cancelled && setLoadError(true));
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, pathname, close]);

  // Close the panel after navigation (state adjusted during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Refresh the plan on every page so the badge reflects what just changed.
  useEffect(() => {
    let cancelled = false;
    api<CoordinatorPlan>("/api/coordinator")
      .then((p) => !cancelled && setPlan(p))
      .catch(() => !cancelled && setPlan(null));
    return () => {
      cancelled = true;
    };
  }, [pathname, open]);

  const next = plan?.queue.find((q) => q.action.kind !== "wait" && q.action.kind !== "none") ?? null;
  const needYou = plan
    ? plan.counts.awaitingApproval + plan.counts.needsDecision + plan.counts.toVerify + plan.counts.overdue
    : 0;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-3 sm:right-6 sm:bottom-6">
      {open && (
        <div
          ref={panel}
          id="phantom-panel"
          role="dialog"
          aria-label="Phantom assistant"
          tabIndex={-1}
          className="w-[min(92vw,380px)] animate-fade-up overflow-hidden rounded-2xl border border-volt-400/25 bg-ink-850/95 shadow-2xl shadow-black/60 outline-none backdrop-blur"
        >
          <div className="flex items-start gap-3 border-b border-line bg-gradient-to-br from-volt-500/15 to-transparent p-4">
            <Ghost mood={status?.mood ?? "idle"} className="size-12" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-volt-300 uppercase">Phantom</p>
              <p className="mt-0.5 font-display text-sm font-semibold text-white">
                {status ? status.title : loadError ? "I could not reach the site data." : "Checking the site…"}
              </p>
              {status && <p className="mt-1 text-xs leading-5 text-slate-300">{status.body}</p>}
            </div>
            <button
              type="button"
              onClick={close}
              className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
              aria-label="Close Phantom"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="space-y-4 p-4">
            {next && (
              <div className="rounded-xl border border-volt-400/40 bg-volt-500/10 p-3">
                <p className="text-[11px] font-semibold tracking-wide text-volt-300 uppercase">My next move for you</p>
                <p className="mt-1 text-sm font-semibold text-white">{next.action.label}</p>
                <p className="text-xs text-slate-300">
                  {next.title} · {next.action.reason}
                </p>
                <Link
                  href={next.action.href}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-volt-200 hover:text-white"
                >
                  Go there <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            )}
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Lightbulb className="size-3.5 text-amber-300" aria-hidden />
                Tips for {guide.title.toLowerCase()}
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-5 text-slate-300">
                {guide.tips.map((t) => (
                  <li key={t} className="flex gap-2">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-volt-400" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            {status && status.steps.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-white">Recommended next steps</p>
                <ul className="mt-2 space-y-1.5">
                  {status.steps.map((s) => (
                    <li key={s.href + s.label}>
                      <Link
                        href={s.href}
                        className="flex items-center justify-between rounded-lg border border-line bg-ink-900/70 px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-volt-400/50 hover:text-white"
                      >
                        {s.label}
                        <ArrowRight className="size-3.5 text-volt-300" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          if (open) return close();
          setLoadError(false);
          setOpen(true);
        }}
        aria-expanded={open}
        aria-controls="phantom-panel"
        className={cn(
          "group flex items-center gap-2 rounded-full border border-volt-400/40 bg-ink-850/95 p-1.5 sm:pr-4 text-sm font-medium text-white shadow-[0_10px_40px_-10px_rgb(22_143_255/0.8)] backdrop-blur transition-colors hover:border-volt-300",
          open && "border-volt-300",
        )}
      >
        <Ghost className="size-8" animate={!open} />
        {/* The accessible name is built from the visible text, so it always contains it. */}
        <span className="sr-only sm:not-sr-only">
          {open ? (
            <>
              Close<span className="sr-only"> Phantom</span>
            </>
          ) : (
            "Ask Phantom"
          )}
        </span>
        {!open && needYou > 0 && (
          <>
            {" "}
            <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-ink-950 tabular-nums">
              {needYou}
            </span>
            <span className="sr-only"> items need you</span>
          </>
        )}
      </button>
    </div>
  );
}
