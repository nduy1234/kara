"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { CloudUpload, FlaskConical, Image as ImageIcon, LoaderCircle, ShieldCheck, Video, X } from "lucide-react";
import { Ghost } from "@/components/phantom/ghost";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { uploadWithProgress } from "@/lib/api-client";
import { FRAME_LIMITS, OUTCOME_LABEL, type Verification } from "@/lib/domain/types";
import { appendFrames, extractFrames, imagesToFrames, type ExtractedFrame } from "@/lib/frames";
import { cn, formatBytes, percent } from "@/lib/utils";
import { onTabListKeyDown } from "@/lib/a11y";

type Mode = "video" | "images";
type Phase = "idle" | "preparing" | "ready" | "uploading" | "verifying";

/**
 * Follow-up evidence for repair verification [repair-verification 1]: a video (frames extracted
 * in the browser) or up to 8 photos. In Demo mode, sample tasks can use seeded sample evidence.
 */
export function VerifyForm({
  defectId,
  isRealAI = true,
  sampleAvailable = false,
}: {
  defectId: string;
  location?: string;
  isRealAI?: boolean;
  sampleAvailable?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const urls = useRef<string[]>([]);
  const [mode, setMode] = useState<Mode>("video");
  const [video, setVideo] = useState<File | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [duration, setDuration] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = `follow-up-${defectId}`;

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  function clear() {
    setVideo(null);
    setFrames([]);
    setDuration(null);
    setPhase("idle");
    setError(null);
  }

  async function choose(list: FileList | null) {
    if (!list || list.length === 0) return;
    clear();
    const files = [...list];
    setPhase("preparing");
    try {
      if (mode === "video") {
        const f = files[0]!;
        if (!/^video\/(mp4|quicktime|webm|x-m4v)$/.test(f.type) && !/\.(mp4|mov|m4v|webm)$/i.test(f.name))
          throw new Error("Use an MP4, MOV, or WebM video, or switch to Photos.");
        const r = await extractFrames(f, { maxFrames: FRAME_LIMITS.verification.max, minSpacingSec: 1 });
        r.frames.forEach((fr) => urls.current.push(fr.url));
        setVideo(f);
        setDuration(r.durationSec);
        setFrames(r.frames);
      } else {
        const r = await imagesToFrames(files, FRAME_LIMITS.verification.max);
        r.forEach((fr) => urls.current.push(fr.url));
        setFrames(r);
      }
      setPhase("ready");
    } catch (err) {
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Could not read the evidence.");
    }
  }

  async function submit(source: "video" | "images" | "sample") {
    const form = new FormData();
    form.set("source", source);
    if (source === "video" && video) {
      form.set("video", video);
      if (duration !== null) form.set("durationSec", String(Math.round(duration)));
    }
    if (source !== "sample") appendFrames(form, frames);
    setError(null);
    setPhase("uploading");
    try {
      const v = await uploadWithProgress<Verification>(`/api/defects/${defectId}/verifications`, form, (p) => {
        setProgress(p);
        if (p >= 1) setPhase("verifying");
      });
      toast({
        kind: v.outcome === "visually_verified" ? "success" : v.outcome === "unresolved" ? "error" : "info",
        title: `${isRealAI ? "" : "Demo result: "}${OUTCOME_LABEL[v.outcome]}`,
        body: `${percent(v.confidence)} confidence. ${v.outcomeReasons[0] ?? ""}${isRealAI ? "" : " Simulated, not AI analysis."}`,
      });
      clear();
      router.refresh();
    } catch (err) {
      setPhase(source === "sample" ? "idle" : "ready");
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setProgress(0);
    }
  }

  if (phase === "uploading" || phase === "verifying") {
    return (
      <div
        className="flex items-center gap-3 rounded-xl border border-volt-400/30 bg-volt-500/5 p-4"
        aria-live="polite"
      >
        <Ghost mood="scanning" className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">
            {phase === "uploading"
              ? `Uploading follow-up evidence… ${Math.round(progress * 100)}%`
              : isRealAI
                ? "Comparing original and follow-up evidence…"
                : "Preparing demo result…"}
          </p>
          <div className="mt-2 h-1 rounded-full bg-white/5">
            <div
              className={cn(
                "h-1 rounded-full bg-volt-400 transition-[width]",
                phase === "verifying" && "animate-pulse",
              )}
              style={{ width: `${phase === "verifying" ? 100 : progress * 100}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div role="tablist" onKeyDown={onTabListKeyDown} aria-label="Evidence type" className="flex gap-1.5">
        {(["video", "images"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            tabIndex={mode === m ? 0 : -1}
            onClick={() => {
              setMode(m);
              clear();
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
              mode === m ? "bg-volt-600 text-white" : "bg-white/[0.04] text-slate-300 hover:text-white",
            )}
          >
            {m === "video" ? (
              <Video className="size-3.5" aria-hidden />
            ) : (
              <ImageIcon className="size-3.5" aria-hidden />
            )}
            {m === "video" ? "Video" : "Photos"}
          </button>
        ))}
      </div>

      {phase !== "ready" && (
        <label
          htmlFor={inputId}
          onDragOver={(e: DragEvent) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e: DragEvent) => {
            e.preventDefault();
            setDragging(false);
            void choose(e.dataTransfer.files);
          }}
          className={cn(
            "flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors focus-within:border-volt-400",
            dragging ? "border-volt-400 bg-volt-500/10" : "border-line-strong bg-ink-900/50 hover:border-volt-400/60",
          )}
        >
          {phase === "preparing" ? (
            <LoaderCircle className="size-5 shrink-0 animate-spin text-volt-300" aria-hidden />
          ) : (
            <CloudUpload className="size-5 shrink-0 text-volt-300" aria-hidden />
          )}
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-medium text-white">
              {phase === "preparing"
                ? mode === "video"
                  ? "Extracting frames…"
                  : "Preparing photos…"
                : mode === "video"
                  ? "Drop the follow-up video, or browse"
                  : "Drop up to 8 follow-up photos, or browse"}
            </span>
            <span className="text-xs text-slate-400">
              {mode === "video"
                ? "MP4, MOV, or WebM · 10–20 s, same angle as the original"
                : "JPEG, PNG, or WebP · close-up and wide shots of the repaired area"}
            </span>
          </span>
          <input
            id={inputId}
            type="file"
            multiple={mode === "images"}
            accept={
              mode === "video"
                ? "video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                : "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            }
            className="sr-only"
            disabled={phase === "preparing"}
            onChange={(e) => void choose(e.target.files)}
          />
        </label>
      )}

      {phase === "ready" && (
        <div className="rounded-xl border border-line bg-ink-900/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-300">
            <span>
              {frames.length} follow-up image{frames.length === 1 ? "" : "s"}
              {video ? ` from ${video.name} (${formatBytes(video.size)})` : ""}
            </span>
            <button
              type="button"
              onClick={clear}
              className="inline-flex items-center gap-1 rounded px-1 text-slate-400 hover:text-white"
              aria-label="Remove evidence"
            >
              <X className="size-3.5" aria-hidden /> Remove
            </button>
          </div>
          <ul className="grid grid-cols-4 gap-1.5">
            {frames.map((f) => (
              <li key={f.timestampSec} className="aspect-video overflow-hidden rounded-md bg-ink-800 ring-1 ring-line">
                <img loading="lazy" decoding="async" src={f.url} alt="" className="size-full object-cover" />
              </li>
            ))}
          </ul>
          {frames.length < 2 && (
            <p className="mt-2 text-xs text-amber-200/80">
              One image is often not enough to judge. Add a wide shot and a close-up if you can.
            </p>
          )}
        </div>
      )}

      <Button onClick={() => submit(mode)} disabled={phase !== "ready"} className="w-full">
        <ShieldCheck className="size-4" aria-hidden />
        {isRealAI ? "Compare and verify" : "Run demo verification"}
      </Button>
      {sampleAvailable && !isRealAI && (
        <Button
          variant="secondary"
          onClick={() => submit("sample")}
          disabled={phase === "preparing"}
          className="w-full"
        >
          <FlaskConical className="size-4" aria-hidden /> Use seeded sample evidence
        </Button>
      )}
      <FormError message={error} />
    </div>
  );
}
