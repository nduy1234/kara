"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { CircleX, CloudUpload, Film, Images, RefreshCw, Sparkles } from "lucide-react";
import { Ghost } from "@/components/phantom/ghost";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { useToast } from "@/components/ui/toast";
import { api, uploadWithProgress } from "@/lib/api-client";
import { FRAME_LIMITS, type Inspection, type Project } from "@/lib/domain/types";
import { appendFrames, extractFrames, type ExtractedFrame } from "@/lib/frames";
import { cn, formatBytes, formatTimestamp } from "@/lib/utils";

const ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm";
const MAX_DURATION_SEC = 30 * 60;

type Phase = "idle" | "extracting" | "ready" | "uploading" | "analyzing";

/** Validate type and size before decoding anything [video-inspection-workflow 1]. */
function validateFile(f: File, maxUploadMb: number): string | null {
  const okType = /^video\/(mp4|quicktime|webm|x-m4v)$/.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  if (!okType) return `"${f.name}" is not a supported video. Use MP4, MOV, or WebM.`;
  if (f.size === 0) return "That file is empty.";
  if (f.size > maxUploadMb * 1024 * 1024)
    return `That video is ${formatBytes(f.size)}. The limit is ${maxUploadMb} MB.`;
  return null;
}

export function InspectionUploader({
  projects,
  maxUploadMb,
  isRealAI,
  providerLabel,
}: {
  projects: Project[];
  maxUploadMb: number;
  isRealAI: boolean;
  providerLabel: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [liveFrames, setLiveFrames] = useState<ExtractedFrame[]>([]);
  const [scan, setScan] = useState({ done: 0, total: 0 });
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState(2);
  const [error, setError] = useState<string | null>(null);

  const track = (u: string) => (urls.current.push(u), u);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // While the provider works, advance the visible step on a schedule but never past the last.
  // Step 3 is set where the phase changes to "analyzing".
  useEffect(() => {
    if (phase !== "analyzing") return;
    const t = setTimeout(() => setStep(4), 8000);
    return () => clearTimeout(t);
  }, [phase]);

  function reset() {
    abort.current?.abort();
    setFile(null);
    setPreview(null);
    setDuration(null);
    setFrames([]);
    setLiveFrames([]);
    setPhase("idle");
    setError(null);
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    reset();
    const problem = validateFile(f, maxUploadMb);
    if (problem) return setError(problem);
    setFile(f);
    setPreview(track(URL.createObjectURL(f)));
    setPhase("extracting");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const result = await extractFrames(f, {
        maxFrames: FRAME_LIMITS.inspection.max,
        signal: controller.signal,
        onFrame: (frame, done, total) => {
          track(frame.url);
          setScan({ done, total });
          setLiveFrames((prev) => [...prev.slice(-11), frame]);
        },
      });
      if (result.durationSec > MAX_DURATION_SEC)
        throw new Error("Videos longer than 30 minutes are not supported. Trim the walkthrough and try again.");
      result.frames.forEach((fr) => track(fr.url));
      setDuration(result.durationSec);
      setFrames(result.frames);
      setPhase("ready");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPhase("idle");
      setFile(null);
      setError(err instanceof Error ? err.message : "Could not read this video.");
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void choose(e.dataTransfer.files[0]);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file || frames.length === 0) return setError("Choose a walkthrough video first.");
    const form = new FormData(e.currentTarget);
    form.set("video", file);
    if (duration !== null) form.set("durationSec", String(Math.round(duration)));
    appendFrames(form, frames);
    setError(null);
    setProgress(0);
    const controller = new AbortController();
    abort.current = controller;
    let inspection: Inspection | null = null;
    try {
      setPhase("uploading");
      inspection = await uploadWithProgress<Inspection>("/api/inspections", form, setProgress, controller.signal);
      setStep(3);
      setPhase("analyzing");
      await api<Inspection>(`/api/inspections/${inspection.id}/analyze`, { method: "POST" });
      toast(
        isRealAI
          ? { kind: "success", title: "Inspection complete", body: "Review the findings and their evidence frames." }
          : {
              kind: "info",
              title: "Demo inspection ready",
              body: "Findings are simulated samples on your real frames. No AI analysis was performed.",
            },
      );
      router.push(`/inspections/${inspection.id}`);
      router.refresh();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setPhase("ready");
        toast({ kind: "info", title: "Upload cancelled" });
        return;
      }
      const message = err instanceof Error ? err.message : "Upload failed.";
      setPhase("ready");
      setError(message);
      toast({ kind: "error", title: inspection ? "Analysis failed" : "Upload failed", body: message });
      if (inspection) {
        router.push(`/inspections/${inspection.id}`);
        router.refresh();
      }
    }
  }

  const steps = [
    {
      label: "Read video",
      detail: duration ? `${formatTimestamp(duration)} · ${file ? formatBytes(file.size) : ""}` : "",
    },
    {
      label: "Extract representative frames",
      detail:
        phase === "extracting" ? `Scanning ${scan.done}/${scan.total}` : `${frames.length} frames with timestamps`,
    },
    {
      label: "Upload video and frames",
      detail: phase === "uploading" ? `${Math.round(progress * 100)}%` : phase === "analyzing" ? "Done" : "",
    },
    {
      label: isRealAI ? `Analyze frames with ${providerLabel}` : "Attach simulated demo findings",
      detail: isRealAI ? "Defects, severity, confidence" : "Demo mode: no AI analysis",
    },
    { label: "Build structured findings", detail: "Evidence image and timestamp on every finding" },
  ];
  const currentStep = phase === "extracting" ? 1 : phase === "ready" ? 2 : phase === "uploading" ? 2 : step;
  const busy = phase === "uploading" || phase === "analyzing";

  if (busy) {
    return (
      <div className="space-y-6" aria-live="polite">
        <div className="relative overflow-hidden rounded-xl border border-line bg-black">
          {preview && (
            <video
              src={preview}
              muted
              autoPlay
              loop
              playsInline
              className="aspect-video w-full object-cover opacity-60"
            />
          )}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-scan bg-volt-300 shadow-[0_0_20px_4px_rgb(62_171_255/0.8)] [--scan-h:240px]"
            aria-hidden
          />
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-ink-950/80 py-1 pr-3 pl-1 text-xs text-white backdrop-blur">
            <Ghost mood="scanning" className="size-7" />
            {phase === "uploading"
              ? `Uploading ${Math.round(progress * 100)}%`
              : isRealAI
                ? "Phantom is inspecting the frames…"
                : "Preparing demo findings…"}
          </div>
        </div>
        {phase === "uploading" && (
          <div className="flex items-center gap-3">
            <div
              className="h-1.5 flex-1 rounded-full bg-white/5"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              aria-label="Upload progress"
            >
              <div
                className="h-1.5 rounded-full bg-volt-400 transition-[width]"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => abort.current?.abort()}>
              <CircleX className="size-3.5" aria-hidden /> Cancel
            </Button>
          </div>
        )}
        <Stepper current={currentStep} steps={steps} />
        <p className="text-xs text-slate-400">Real AI analysis can take up to two minutes. Keep this page open.</p>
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
            dragging
              ? "border-volt-400 bg-volt-500/10"
              : "border-line-strong bg-ink-900/50 hover:border-volt-400/60 hover:bg-volt-500/5",
          )}
        >
          <span className="grid size-12 place-items-center rounded-full bg-volt-500/10 text-volt-300 ring-1 ring-volt-400/30 transition-transform group-hover:scale-105">
            <CloudUpload className="size-6" aria-hidden />
          </span>
          <span className="mt-4 text-sm font-medium text-white">Drop a walkthrough video, or browse</span>
          <span className="mt-1 text-xs text-slate-400">MP4, MOV, or WebM up to {maxUploadMb} MB and 30 minutes</span>
          <input
            id="video"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-ink-900/60">
          {preview && (
            <video
              src={preview}
              controls
              playsInline
              className="aspect-video w-full bg-black"
              aria-label="Video preview"
            />
          )}
          <div className="flex items-center gap-3 px-4 py-3">
            <Film className="size-5 shrink-0 text-volt-300" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{file.name}</p>
              <p className="text-xs text-slate-400">
                {formatBytes(file.size)}
                {duration ? ` · ${formatTimestamp(duration)}` : ""}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={reset}>
              <RefreshCw className="size-3.5" aria-hidden /> Replace
            </Button>
          </div>
        </div>
      )}

      {(phase === "extracting" || phase === "ready") && (
        <div className="rounded-xl border border-line bg-ink-900/50 p-3" aria-live="polite">
          <p className="mb-2 flex items-center justify-between text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <Images className="size-3.5 text-volt-300" aria-hidden />
              {phase === "extracting"
                ? `Extracting frames… ${scan.done}/${scan.total}`
                : `${frames.length} representative frames ready for analysis`}
            </span>
            {phase === "ready" && <span className="text-slate-500">Near-duplicate frames skipped</span>}
          </p>
          <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {(phase === "ready" ? frames : liveFrames).map((f) => (
              <li
                key={f.timestampSec}
                className="relative aspect-video overflow-hidden rounded-md bg-ink-800 ring-1 ring-line"
              >
                <img
                  loading="lazy"
                  decoding="async"
                  src={f.url}
                  alt={`Frame at ${formatTimestamp(f.timestampSec)}`}
                  className="size-full object-cover"
                />
                <span className="absolute right-0.5 bottom-0.5 rounded bg-ink-950/85 px-1 font-mono text-[9px] text-white">
                  {formatTimestamp(f.timestampSec)}
                </span>
              </li>
            ))}
            {phase === "extracting" && <li className="skeleton aspect-video rounded-md" aria-hidden />}
          </ul>
        </div>
      )}

      <Field label="Inspection title" htmlFor="title">
        <Input id="title" name="title" required maxLength={120} placeholder="Level 2 rough-in walkthrough" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Project" htmlFor="projectId">
          <Select id="projectId" name="projectId" required>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Location" htmlFor="location">
          <Input id="location" name="location" maxLength={200} placeholder="Level 2, Units 201–204" />
        </Field>
      </div>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={phase !== "ready"}>
        <Sparkles className="size-4" aria-hidden />
        {phase === "extracting"
          ? "Extracting frames…"
          : isRealAI
            ? "Upload and inspect"
            : "Upload and run demo inspection"}
      </Button>
      {!isRealAI && (
        <p className="text-xs text-amber-200/80">
          Demo mode: findings will be simulated sample results attached to your real frames, not AI analysis.
        </p>
      )}
    </form>
  );
}
