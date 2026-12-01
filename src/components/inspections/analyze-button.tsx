"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";

export function AnalyzeButton({
  inspectionId,
  label = "Run AI analysis",
  variant = "primary",
}: {
  inspectionId: string;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      await api(`/api/inspections/${inspectionId}/analyze`, { method: "POST" });
      toast({ kind: "success", title: "Analysis complete", body: "Phantom refreshed the findings." });
    } catch (err) {
      toast({ kind: "error", title: "Analysis failed", body: err instanceof Error ? err.message : "Unknown error." });
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <Button onClick={run} disabled={busy} variant={variant}>
      {busy ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
      ) : (
        <Sparkles className="size-4" aria-hidden />
      )}
      {busy ? "Phantom is inspecting…" : label}
    </Button>
  );
}
