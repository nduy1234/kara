"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDown, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/**
 * Generate and download a PDF report [audit-journal-history 7]. Uses POST because generating a
 * report writes its SHA-256 to the journal.
 */
export function ReportButton({
  href,
  label = "Download PDF report",
  variant = "primary",
  size = "md",
}: {
  href: string;
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(href, { method: "POST" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `Report failed with status ${res.status}.`);
      }
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "phantominspect-report.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast({
        kind: "success",
        title: `Report ${res.headers.get("X-Report-Id") ?? ""} downloaded`,
        body: `SHA-256 ${res.headers.get("X-Report-Sha256")?.slice(0, 16) ?? ""}… recorded in the journal.`,
      });
      router.refresh();
    } catch (err) {
      toast({ kind: "error", title: "Report failed", body: err instanceof Error ? err.message : "Unknown error." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button onClick={download} disabled={busy} variant={variant} size={size}>
      {busy ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
      ) : (
        <FileDown className="size-4" aria-hidden />
      )}
      {busy ? "Generating…" : label}
    </Button>
  );
}
