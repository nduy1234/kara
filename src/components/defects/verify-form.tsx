"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError, Input } from "@/components/ui/field";
import { api, readVideoDuration } from "@/lib/api-client";
import type { Verification } from "@/lib/domain/types";
import { humanize, percent } from "@/lib/utils";

/** Upload a follow-up video for AI repair verification [repair-verification 1]. */
export function VerifyForm({ defectId, compact = false }: { defectId: string; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Verification | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const file = form.get("video");
    if (!(file instanceof File) || file.size === 0) return setError("Choose a follow-up video.");
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const duration = await readVideoDuration(file);
      if (duration !== null) form.set("durationSec", String(Math.round(duration)));
      const v = await api<Verification>(`/api/defects/${defectId}/verifications`, { method: "POST", body: form });
      setResult(v);
      formEl.reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className={compact ? "flex flex-col gap-2 sm:flex-row" : "space-y-3"}>
        <Input
          name="video"
          type="file"
          aria-label="Follow-up video"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          required
          disabled={busy}
          className="file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-sm file:font-medium file:text-brand-700"
        />
        <Button type="submit" disabled={busy} className="shrink-0">
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
          {busy ? "Verifying…" : "Verify repair"}
        </Button>
      </div>
      {result && (
        <p className="text-sm text-slate-700" aria-live="polite">
          AI verdict: <strong>{humanize(result.verdict)}</strong> ({percent(result.confidence)}). {result.reasoning}
        </p>
      )}
      <FormError message={error} />
    </form>
  );
}
