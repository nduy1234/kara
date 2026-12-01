"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import { VERDICTS } from "@/lib/domain/types";
import { humanize } from "@/lib/utils";

/** Inspector override of an AI verdict [repair-verification 4]. */
export function OverrideForm({ verificationId }: { verificationId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api(`/api/verifications/${verificationId}/override`, jsonInit("POST", { verdict: form.get("verdict"), reason: form.get("reason") }));
      toast({ kind: "success", title: "Override recorded", body: `Verdict set to ${humanize(String(form.get("verdict")))}.` });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Override failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-volt-300 hover:text-volt-200">
        <Gavel className="size-3.5" aria-hidden /> Override verdict
      </button>
    );
  }
  return (
    <form onSubmit={onSubmit} className="mt-2 space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select name="verdict" aria-label="Verdict" className="sm:w-44">
          {VERDICTS.map((v) => (
            <option key={v} value={v}>{humanize(v)}</option>
          ))}
        </Select>
        <Input name="reason" aria-label="Reason" required maxLength={500} placeholder="Reason for override" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>Save override</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <FormError message={error} />
    </form>
  );
}
