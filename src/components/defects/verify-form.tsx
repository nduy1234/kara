"use client";

import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { LoaderCircle, ShieldCheck, CloudUpload } from "lucide-react";
import { Ghost } from "@/components/phantom/ghost";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { readVideoDuration, uploadWithProgress } from "@/lib/api-client";
import type { Verification } from "@/lib/domain/types";
import { verdictMessage } from "@/lib/phantom";
import { cn, formatBytes, humanize, percent } from "@/lib/utils";

/** Upload a follow-up video for AI repair verification [repair-verification 1]. */
export function VerifyForm({ defectId, location }: { defectId: string; location: string }) {
  const router = useRouter();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "verifying">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputId = `follow-up-${defectId}`;

  function choose(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!/^video\/(mp4|quicktime|webm)$/.test(f.type) && !/\.(mp4|mov|webm)$/i.test(f.name)) {
      setError("Use an MP4, MOV, or WebM video.");
      return;
    }
    setFile(f);
  }

  async function submit() {
    if (!file) return setError("Choose a follow-up video.");
    const form = new FormData();
    form.set("video", file);
    const duration = await readVideoDuration(file);
    if (duration !== null) form.set("durationSec", String(Math.round(duration)));
    setError(null);
    setPhase("uploading");
    try {
      const v = await uploadWithProgress<Verification>(`/api/defects/${defectId}/verifications`, form, (p) => {
        setProgress(p);
        if (p >= 1) setPhase("verifying");
      });
      const msg = verdictMessage(v.verdict, location);
      toast({
        kind: v.verdict === "verified" ? "success" : v.verdict === "not_fixed" ? "error" : "info",
        title: msg.title,
        body: `${humanize(v.verdict)} at ${percent(v.confidence)} confidence. ${v.reasoning}`,
      });
      setFile(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setPhase("idle");
      setProgress(0);
    }
  }

  if (phase !== "idle") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-volt-400/30 bg-volt-500/5 p-4" aria-live="polite">
        <Ghost mood="scanning" className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">{phase === "uploading" ? `Uploading follow-up… ${Math.round(progress * 100)}%` : "Comparing before and after…"}</p>
          <div className="mt-2 h-1 rounded-full bg-white/5">
            <div className={cn("h-1 rounded-full bg-volt-400 transition-[width]", phase === "verifying" && "animate-pulse")} style={{ width: `${phase === "verifying" ? 100 : progress * 100}%` }} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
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
          choose(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors focus-within:border-volt-400",
          dragging ? "border-volt-400 bg-volt-500/10" : "border-line-strong bg-ink-900/50 hover:border-volt-400/60",
        )}
      >
        <CloudUpload className="size-5 shrink-0 text-volt-300" aria-hidden />
        <span className="min-w-0 flex-1 text-sm">
          {file ? (
            <>
              <span className="block truncate font-medium text-white">{file.name}</span>
              <span className="text-xs text-slate-400">{formatBytes(file.size)} · click to replace</span>
            </>
          ) : (
            <>
              <span className="block font-medium text-white">Drop the follow-up clip, or browse</span>
              <span className="text-xs text-slate-400">10–20 seconds, same angle as the original</span>
            </>
          )}
        </span>
        <input id={inputId} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
      </label>
      <Button onClick={submit} disabled={!file} className="w-full">
        {phase !== "idle" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
        Verify repair with Phantom
      </Button>
      <FormError message={error} />
    </div>
  );
}
