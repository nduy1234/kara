import { CircleAlert, CircleCheck, CircleHelp, ShieldAlert, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfidenceMeter } from "@/components/ui/confidence";
import {
  awaitingApproval,
  effectiveOutcome,
  latestDecision,
  OUTCOME_LABEL,
  type Verification,
  type VerificationOutcome,
} from "@/lib/domain/types";
import { STANDARD_LIMITATIONS } from "@/lib/domain/verification";
import { cn, formatDateTime, humanize } from "@/lib/utils";
import { VerificationDisclaimer } from "./disclaimer";

const OUTCOME_STYLE: Record<
  VerificationOutcome,
  { icon: typeof CircleCheck; tone: string; ring: string; blurb: string }
> = {
  visually_verified: {
    icon: CircleCheck,
    tone: "text-emerald-300",
    ring: "border-emerald-400/30 from-emerald-400/15",
    blurb: "The available evidence indicates the original visible defect has been addressed.",
  },
  unresolved: {
    icon: CircleAlert,
    tone: "text-rose-300",
    ring: "border-rose-400/30 from-rose-500/15",
    blurb: "The original visible defect remains apparent.",
  },
  human_review_required: {
    icon: CircleHelp,
    tone: "text-orange-300",
    ring: "border-orange-400/30 from-orange-400/15",
    blurb: "The evidence is insufficient, ambiguous, inconsistent, or the repair is safety-critical.",
  },
};

/** Outcome, confidence, reasoning, remaining damage, and limitations [repair-verification 7]. */
export function VerificationResult({ v, threshold }: { v: Verification; threshold: number }) {
  const outcome = effectiveOutcome(v);
  const decision = latestDecision(v);
  const style = OUTCOME_STYLE[outcome];
  const Icon = style.icon;
  const isDemo = v.provider === "demo";
  return (
    <div className="space-y-4">
      <div className={cn("rounded-2xl border bg-gradient-to-br to-transparent p-4", style.ring)}>
        <div className="flex items-start gap-3">
          <Icon className={cn("mt-0.5 size-7 shrink-0", style.tone)} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className={cn("font-display text-xl font-semibold tracking-wide uppercase", style.tone)}>
              {OUTCOME_LABEL[outcome]}
            </p>
            <p className="mt-0.5 text-sm text-slate-300">{style.blurb}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {isDemo && <Badge tone="amber">Demo result · simulated</Badge>}
              {decision && (
                <Badge tone="violet">
                  {decision.kind === "approval" ? "Approved by inspector" : "Overridden by inspector"}
                </Badge>
              )}
              {v.safetyCritical && (
                <Badge tone="rose" dot>
                  Safety-critical
                </Badge>
              )}
              {awaitingApproval(v) && <Badge tone="orange">Awaiting human approval</Badge>}
              <Badge>
                {v.sourceType === "video"
                  ? "Follow-up video"
                  : v.sourceType === "images"
                    ? "Follow-up photos"
                    : "Seeded sample evidence"}
              </Badge>
              <Badge>
                {v.frames.length} image{v.frames.length === 1 ? "" : "s"}
              </Badge>
            </div>
          </div>
        </div>
        <ConfidenceMeter
          value={v.confidence}
          threshold={threshold}
          className="mt-4"
          label={isDemo ? "Confidence (simulated)" : "AI confidence"}
        />
      </div>

      <section>
        <h3 className="text-xs font-medium tracking-wide text-slate-300">Why this outcome</h3>
        <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
          {v.outcomeReasons.map((r) => (
            <li key={r} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-volt-400" aria-hidden />
              {r}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="text-xs font-medium tracking-wide text-slate-300">
          {isDemo ? "Explanation (simulated)" : "AI reasoning"}
        </h3>
        <p className="mt-1.5 text-sm leading-6 text-slate-200">{v.reasoning}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-white/[0.03] p-2">
            <dt className="text-slate-500">Raw verdict</dt>
            <dd className="text-white">{humanize(v.verdict)}</dd>
          </div>
          <div className="rounded-lg bg-white/[0.03] p-2">
            <dt className="text-slate-500">Same location</dt>
            <dd className="text-white">{humanize(v.sameLocation)}</dd>
          </div>
          <div className="rounded-lg bg-white/[0.03] p-2">
            <dt className="text-slate-500">Evidence quality</dt>
            <dd className="text-white">{humanize(v.evidenceQuality)}</dd>
          </div>
          <div className="rounded-lg bg-white/[0.03] p-2">
            <dt className="text-slate-500">Checked</dt>
            <dd className="text-white">{formatDateTime(v.createdAt)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-slate-500">
          {isDemo ? "Demo mode (simulated, not AI analysis)" : `Provider: ${v.provider} · ${v.model}`}
        </p>
      </section>

      {v.remainingDamage.length > 0 && (
        <section>
          <h3 className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-rose-300">
            <TriangleAlert className="size-3.5" aria-hidden />
            Remaining visible damage
          </h3>
          <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
            {v.remainingDamage.map((r) => (
              <li key={r} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-rose-400" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-slate-300">
          <ShieldAlert className="size-3.5" aria-hidden />
          Limitations
        </h3>
        <ul className="mt-1.5 space-y-1 text-xs leading-5 text-slate-400">
          {[...v.limitations, ...STANDARD_LIMITATIONS].map((l) => (
            <li key={l} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-slate-500" aria-hidden />
              {l}
            </li>
          ))}
        </ul>
      </section>

      {v.decisions.length > 0 && (
        <section>
          <h3 className="text-xs font-medium tracking-wide text-slate-300">Human decisions</h3>
          <p className="mt-1 text-xs text-slate-400">
            Original result kept on record: <span className="text-slate-200">{OUTCOME_LABEL[v.outcome]}</span>.
            Decisions are added, never written over it.
          </p>
          <ol className="mt-2 space-y-1.5">
            {v.decisions.map((d, i) => (
              <li
                key={d.id}
                className="rounded-lg bg-violet-400/10 px-3 py-2 text-xs text-violet-100 ring-1 ring-inset ring-violet-400/30"
              >
                <span className="font-semibold">
                  #{i + 1} {d.kind === "approval" ? "Approved" : "Overrode"}: {OUTCOME_LABEL[d.outcome]}
                </span>{" "}
                · {d.actor} · {formatDateTime(d.at)}
                {d.acknowledgedSafety ? " · safety acknowledgment given" : ""}
                <span className="mt-0.5 block text-violet-100/80">{d.reason}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <VerificationDisclaimer />
    </div>
  );
}
