"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, FastForward, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { Badge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import { PRIORITY_LABEL } from "@/lib/domain/coordinator";
import { OUTCOME_LABEL } from "@/lib/domain/types";
import type { DemoState } from "@/lib/services/demo";
import { cn, formatTimestamp } from "@/lib/utils";

const SAMPLE_TAG = "Sample illustration";
const OUTCOME_TONE = { visually_verified: "emerald", unresolved: "rose", human_review_required: "amber" } as const;

function SampleImage({ src, alt, label }: { src: string; alt: string; label: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-ink-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" decoding="async" src={`/${src}`} alt={alt} className="aspect-video w-full object-cover" />
      <figcaption className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs text-slate-300">
        <span className="truncate">{label}</span>
        <span className="shrink-0 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
          {SAMPLE_TAG}
        </span>
      </figcaption>
    </figure>
  );
}

/** Guided, repeatable Project Riverside demo [demo-experience]. */
export function DemoRunner({ initial }: { initial: DemoState }) {
  const toast = useToast();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const { step, steps, inspection, tasks, followUp, final } = state;
  const done = step >= steps.length;

  async function act(action: "next" | "run_all" | "reset") {
    setBusy(action);
    try {
      const next = await api<DemoState>("/api/demo", jsonInit("POST", { action }));
      setState(next);
      if (action === "reset")
        toast({ kind: "success", title: "Demo reset", body: "Project Riverside is back to its starting point." });
    } catch (err) {
      toast({ kind: "error", title: "Demo step failed", body: err instanceof Error ? err.message : "Unknown error." });
    } finally {
      setBusy(null);
    }
  }

  const spinner = <LoaderCircle className="size-4 animate-spin" aria-hidden />;

  return (
    <div className="space-y-6">
      <Card>
        <CardBody className="space-y-4">
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Demo steps">
            {steps.map((label, i) => {
              const state = i < step ? "done" : i === step ? "current" : "todo";
              return (
                <li
                  key={label}
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                    state === "done" && "border-emerald-400/30 bg-emerald-400/5 text-emerald-100",
                    state === "current" && "border-volt-400/50 bg-volt-400/10 text-white",
                    state === "todo" && "border-line text-slate-400",
                  )}
                >
                  <span className="font-mono text-xs">{i + 1}</span>
                  <span>{label}</span>
                  {state === "done" && (
                    <CircleCheck className="ml-auto size-4 shrink-0 text-emerald-300" aria-label="done" />
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => act("next")}
              disabled={busy !== null || done}
              className="h-auto min-h-9 text-left whitespace-normal"
            >
              {busy === "next" ? spinner : <Play className="size-4" aria-hidden />}
              {done ? "Demo complete" : `Step ${step + 1}: ${steps[step]}`}
            </Button>
            <Button variant="secondary" onClick={() => act("run_all")} disabled={busy !== null || done}>
              {busy === "run_all" ? spinner : <FastForward className="size-4" aria-hidden />}
              Run all remaining steps
            </Button>
            <Button variant="secondary" onClick={() => act("reset")} disabled={busy !== null || step === 0}>
              {busy === "reset" ? spinner : <RotateCcw className="size-4" aria-hidden />}
              Reset demo
            </Button>
            {state.runs > 1 && (
              <span className="text-xs text-slate-400">Run {state.runs} · earlier runs are kept in the journal</span>
            )}
          </div>
        </CardBody>
      </Card>

      {final && step >= 6 && (
        <Card glow>
          <CardBody>
            <p className="text-xs font-semibold tracking-wide text-volt-300 uppercase">Final result (simulated)</p>
            <p className="mt-1 font-display text-2xl font-semibold text-white" role="status">
              {final.message}
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-3">
              {tasks.map((t) => (
                <li key={t.id} className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-slate-200">
                  {t.verification?.outcome === "visually_verified" ? (
                    <CircleCheck className="size-4 text-emerald-300" aria-hidden />
                  ) : (
                    <CircleX className="size-4 text-rose-300" aria-hidden />
                  )}
                  <span className="min-w-0">{t.title}:</span>
                  {t.verification && (
                    <Badge tone={OUTCOME_TONE[t.verification.outcome]}>{OUTCOME_LABEL[t.verification.outcome]}</Badge>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-400">
              Visual comparison of sample images with scripted results. Not a code, safety, or inspection certification.{" "}
              <Link className="text-volt-300 underline" href={`/projects/${state.projectId}`}>
                Open the project record and PDF report
              </Link>
            </p>
          </CardBody>
        </Card>
      )}

      {inspection && (
        <Card>
          <CardHeader
            title="Step 1 · Sample walkthrough"
            description={`${inspection.title} · ${inspection.location}`}
            action={
              <Link className="text-sm text-volt-300 underline" href={`/inspections/${inspection.id}`}>
                Open in Inspections
              </Link>
            }
          />
          <CardBody className="grid gap-3 sm:grid-cols-3">
            {inspection.frames.map((f) => (
              <SampleImage
                key={f.fileName}
                src={f.fileName}
                alt={`Sample frame at ${formatTimestamp(f.timestampSec)}`}
                label={`Frame at ${formatTimestamp(f.timestampSec)}`}
              />
            ))}
          </CardBody>
        </Card>
      )}

      {step >= 2 && (
        <Card>
          <CardHeader
            title={step >= 3 ? "Steps 2–4 · Findings and repair tasks" : "Step 2 · Inspection findings"}
            description="Demo mode (simulated): scripted sample findings. No AI analysis was performed."
          />
          <CardBody className="grid gap-4 lg:grid-cols-3">
            {tasks.map((t) => (
              <article key={t.id} className="space-y-2 rounded-xl border border-line p-3">
                <SampleImage
                  src={t.evidenceImage}
                  alt={`Evidence: ${t.title}`}
                  label={`Evidence at ${formatTimestamp(t.timestampSec)}`}
                />
                <h3 className="font-semibold text-white">{t.title}</h3>
                <div className="flex flex-wrap gap-1.5">
                  <SeverityBadge severity={t.severity} />
                  <Badge>Confidence (simulated) {Math.round(t.confidence * 100)}%</Badge>
                  <Badge>@ {formatTimestamp(t.timestampSec)}</Badge>
                </div>
                <p className="text-sm text-slate-300">{t.description}</p>
                <p className="text-xs text-slate-400">{t.location}</p>
                {step >= 3 && (
                  <div className="space-y-1 border-t border-line pt-2 text-xs text-slate-300">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={t.status} />
                      <Badge>{PRIORITY_LABEL[t.priority]}</Badge>
                    </div>
                    <p>{t.contractor ? `Assigned to ${t.contractor}` : `Suggested trade: ${t.suggestedTrade}`}</p>
                    <Link className="text-volt-300 underline" href={`/defects/${t.id}`}>
                      Open task
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </CardBody>
        </Card>
      )}

      {followUp && (
        <Card>
          <CardHeader
            title={
              step >= 6 ? "Steps 5–6 · Follow-up walkthrough and comparison" : "Step 5 · Sample follow-up walkthrough"
            }
            description="After the contractor reported all three repairs done. Sample illustrations; results are scripted."
          />
          <CardBody className="space-y-4">
            {tasks.map((t) => {
              const after = followUp.find((f) => f.title === t.title)!;
              return (
                <div key={t.id} className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-[1fr_1fr_1.2fr]">
                  <SampleImage src={t.evidenceImage} alt={`Original evidence: ${t.title}`} label="Original" />
                  <SampleImage src={after.fileName} alt={`Follow-up evidence: ${t.title}`} label="Follow-up" />
                  <div className="space-y-2 text-sm">
                    <h3 className="font-semibold text-white">{t.title}</h3>
                    {t.verification ? (
                      <>
                        <Badge tone={OUTCOME_TONE[t.verification.outcome]}>
                          {OUTCOME_LABEL[t.verification.outcome]}
                        </Badge>
                        <p className="text-slate-300">{t.verification.reasoning}</p>
                        <p className="text-xs text-slate-400">{t.verification.outcomeReasons.join(" ")}</p>
                        <Link className="text-volt-300 underline" href={`/verification?defect=${t.id}`}>
                          Open in Verification
                        </Link>
                      </>
                    ) : (
                      <p className="text-slate-400">Not compared yet. Run step 6.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
