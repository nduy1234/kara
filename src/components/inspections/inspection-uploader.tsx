"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Film, RefreshCw, Sparkles, CloudUpload } from "lucide-react";
import { Ghost } from "@/components/phantom/ghost";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { useToast } from "@/components/ui/toast";
import { api, readVideoDuration, uploadWithProgress } from "@/lib/api-client";
import type { Inspection, Project } from "@/lib/domain/types";
import { cn, formatBytes, formatTimestamp } from "@/lib/utils";

const ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
const STEPS = [
  { label: "Upload walkthrough", detail: "" },
  { label: "Phantom scans every frame", detail: "Walls, ceilings, openings, finishes" },
  { label: "Detect and rate defects", detail: "Severity, confidence, evidence timestamp" },
  { label: "Build the punch list", detail: "Findings above your threshold go straight in" },
];

type Phase = "idle" | "uploading" | "analyzing";

export function InspectionUploader({ projects, maxUploadMb }: { projects: Project[]; maxUploadMb: number }) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  // While the AI works, advance the visible phase on a schedule but never past the last step.
  useEffect(() => {
    if (phase !== "analyzing") return;
    setStep(1);
    const t1 = setTimeout(() => setStep(2), 4000);
    const t2 = setTimeout(() => setStep(3), 12000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [phase]);

  async function choose(f: File | undefined) {
    setError(null);
    if (!f) return;
    const okType = /^video\/(mp4|quicktime|webm)$/.test(f.type) || /\.(mp4|mov|webm)$/i.test(f.name);
    if (!okType) return setError("That file is not a supported video. Use MP4, MOV, or WebM.");
    if (f.size > maxUploadMb * 1024 * 1024) return setError(`That video is ${formatBytes(f.size)}. The limit is ${maxUploadMb} MB.`);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setDuration(await readVideoDuration(f));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void choose(e.dataTransfer.files[0]);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return setError("Choose a walkthrough video first.");
    const form = new FormData(e.currentTarget);
    form.set("video", file);
    if (duration !== null) form.set("durationSec", String(Math.round(duration)));
    setError(null);
    setProgress(0);
    setStep(0);
    let inspection: Inspection | null = null;
    try {
      setPhase("uploading");
      inspection = await uploadWithProgress<Inspection>("/api/inspections", form, setProgress);
      setPhase("analyzing");
      await api<Inspection>(`/api/inspections/${inspection.id}/analyze`, { method: "POST" });
      toast({ kind: "success", title: "Inspection complete", body: "Phantom finished the walkthrough. Review the findings." });
      router.push(`/inspections/${inspection.id}`);
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setPhase("idle");
      setError(message);
      toast({ kind: "error", title: inspection ? "Analysis failed" : "Upload failed", body: message });
      if (inspection) {
        router.push(`/inspections/${inspection.id}`);
        router.refresh();
      }
    }
  }

  const busy = phase !== "idle";

  if (busy) {
    return (
      <div className="space-y-6" aria-live="polite">
        <div className="relative overflow-hidden rounded-xl border border-line bg-black">
          {preview && <video src={preview} muted autoPlay loop playsInline className="aspect-video w-full object-cover opacity-60" />}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-volt-500/10 to-transparent" aria-hidden />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-scan bg-volt-300 shadow-[0_0_20px_4px_rgb(62_171_255/0.8)] [--scan-h:240px]" aria-hidden />
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-ink-950/80 py-1 pr-3 pl-1 text-xs text-white backdrop-blur">
            <Ghost mood="scanning" className="size-7" />
            {phase === "uploading" ? `Uploading ${Math.round(progress * 100)}%` : "Phantom is inspecting…"}
          </div>
        </div>
        {phase === "uploading" && (
          <div className="h-1.5 rounded-full bg-white/5" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Upload progress">
            <div className="h-1.5 rounded-full bg-volt-400 transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        <Stepper
          current={phase === "uploading" ? 0 : step}
          steps={STEPS.map((s, i) => (i === 0 ? { ...s, detail: phase === "uploading" ? `${Math.round(progress * 100)}% of ${file ? formatBytes(file.size) : ""}` : "Done" } : s))}
        />
        <p className="text-xs text-slate-400">Real AI analysis can take up to two minutes. You can stay on this page.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {!file ? (
        <label
          htmlFor="video"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors focus-within:border-volt-400",
            dragging ? "border-volt-400 bg-volt-500/10" : "border-line-strong bg-ink-900/50 hover:border-volt-400/60 hover:bg-volt-500/5",
          )}
        >
          <span className="grid grid-cols-1 size-12 place-items-center rounded-full bg-volt-500/10 text-volt-300 ring-1 ring-volt-400/30 transition-transform group-hover:scale-105">
            <CloudUpload className="size-6" aria-hidden />
          </span>
          <span className="mt-4 text-sm font-medium text-white">Drop a walkthrough video, or browse</span>
          <span className="mt-1 text-xs text-slate-400">MP4, MOV, or WebM up to {maxUploadMb} MB</span>
          <input
            ref={inputRef}
            id="video"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-ink-900/60">
          {preview && <video src={preview} controls playsInline className="aspect-video w-full bg-black" />}
          <div className="flex items-center gap-3 px-4 py-3">
            <Film className="size-5 shrink-0 text-volt-300" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{file.name}</p>
              <p className="text-xs text-slate-400">
                {formatBytes(file.size)}
                {duration ? ` · ${formatTimestamp(duration)}` : ""}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setFile(null); setPreview(null); setDuration(null); }}>
              <RefreshCw className="size-3.5" aria-hidden /> Replace
            </Button>
          </div>
        </div>
      )}

      <Field label="Inspection title" htmlFor="title">
        <Input id="title" name="title" required maxLength={120} placeholder="Level 2 rough-in walkthrough" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Project" htmlFor="projectId">
          <Select id="projectId" name="projectId" required>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Location" htmlFor="location">
          <Input id="location" name="location" maxLength={200} placeholder="Level 2, Units 201–204" />
        </Field>
      </div>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={!file}>
        <Sparkles className="size-4" aria-hidden /> Upload and let Phantom inspect
      </Button>
    </form>
  );
}
