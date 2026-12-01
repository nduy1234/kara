"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoaderCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { api, readVideoDuration } from "@/lib/api-client";
import type { Inspection, Project } from "@/lib/domain/types";

type Phase = "idle" | "uploading" | "analyzing";

export function UploadForm({ projects, maxUploadMb }: { projects: Project[]; maxUploadMb: number }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const file = form.get("video");
    if (!(file instanceof File) || file.size === 0) return setError("Choose a video file to upload.");
    if (file.size > maxUploadMb * 1024 * 1024) return setError(`Video exceeds the ${maxUploadMb} MB limit.`);

    const duration = await readVideoDuration(file);
    if (duration !== null) form.set("durationSec", String(Math.round(duration)));

    let inspection: Inspection | null = null;
    try {
      setPhase("uploading");
      inspection = await api<Inspection>("/api/inspections", { method: "POST", body: form });
      setPhase("analyzing");
      await api<Inspection>(`/api/inspections/${inspection.id}/analyze`, { method: "POST" });
      router.push(`/inspections/${inspection.id}`);
      router.refresh();
    } catch (err) {
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Upload failed.");
      if (inspection) {
        router.push(`/inspections/${inspection.id}`);
        router.refresh();
      }
    }
  }

  const busy = phase !== "idle";

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Inspection title" htmlFor="title">
        <Input id="title" name="title" required maxLength={120} placeholder="Level 2 rough-in walkthrough" disabled={busy} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Project" htmlFor="projectId">
          <Select id="projectId" name="projectId" required disabled={busy}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Location" htmlFor="location">
          <Input id="location" name="location" maxLength={200} placeholder="Level 2, Units 201–204" disabled={busy} />
        </Field>
      </div>
      <Field label="Walkthrough video" htmlFor="video" hint={`MP4, MOV, or WebM up to ${maxUploadMb} MB. Clips under 2 minutes analyze fastest.`}>
        <Input
          id="video"
          name="video"
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          required
          disabled={busy}
          className="file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-sm file:font-medium file:text-brand-700"
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" disabled={busy} className="w-full sm:w-auto">
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
        {phase === "uploading" ? "Uploading video…" : phase === "analyzing" ? "AI is inspecting the video…" : "Upload and analyze"}
      </Button>
      {phase === "analyzing" && (
        <p className="text-sm text-slate-500" aria-live="polite">
          The AI is watching the walkthrough and locating defects. This can take up to two minutes.
        </p>
      )}
    </form>
  );
}
