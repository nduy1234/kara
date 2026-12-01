"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { api } from "@/lib/api-client";

export function AnalyzeButton({ inspectionId, label = "Run AI analysis" }: { inspectionId: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/inspections/${inspectionId}/analyze`, { method: "POST" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={run} disabled={busy}>
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
        {busy ? "Analyzing…" : label}
      </Button>
      <FormError message={error} />
    </div>
  );
}
