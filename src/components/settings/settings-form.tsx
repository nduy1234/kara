"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/field";
import { api, jsonInit } from "@/lib/api-client";
import type { Settings } from "@/lib/domain/types";

export function SettingsForm({ settings }: { settings: Settings }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api("/api/settings", jsonInit("PUT", payload));
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="AI provider" htmlFor="providerMode" hint="Auto uses Gemini when GEMINI_API_KEY is set, Demo AI otherwise.">
          <Select id="providerMode" name="providerMode" defaultValue={settings.providerMode}>
            <option value="auto">Auto</option>
            <option value="gemini">Gemini only</option>
            <option value="mock">Demo AI only</option>
          </Select>
        </Field>
        <Field label="Gemini model" htmlFor="model" hint="Any Gemini model that accepts video input.">
          <Input id="model" name="model" defaultValue={settings.model} required maxLength={80} />
        </Field>
        <Field label="Confidence threshold" htmlFor="confidenceThreshold" hint="Findings and verdicts below this are held for manual review (0–1).">
          <Input id="confidenceThreshold" name="confidenceThreshold" type="number" min={0} max={1} step={0.05} defaultValue={settings.confidenceThreshold} required />
        </Field>
        <Field label="Max upload size (MB)" htmlFor="maxUploadMb">
          <Input id="maxUploadMb" name="maxUploadMb" type="number" min={1} max={1024} step={1} defaultValue={settings.maxUploadMb} required />
        </Field>
      </div>
      <Field label="Inspection focus" htmlFor="inspectionFocus" hint="Added to every inspection prompt. Describe the project phase and what matters most.">
        <Textarea id="inspectionFocus" name="inspectionFocus" rows={4} maxLength={1000} defaultValue={settings.inspectionFocus} />
      </Field>
      <FormError message={error} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Save settings
        </Button>
        {saved && <span className="text-sm text-emerald-700" aria-live="polite">Saved</span>}
      </div>
    </form>
  );
}
