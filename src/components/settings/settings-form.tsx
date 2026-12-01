"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import type { Settings } from "@/lib/domain/types";

export function SettingsForm({ settings }: { settings: Settings }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(settings.confidenceThreshold);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", jsonInit("PUT", payload));
      toast({ kind: "success", title: "Settings saved", body: "Phantom will use the new configuration from now on." });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field
        label="AI provider"
        htmlFor="providerMode"
        hint="Auto uses Gemini if GEMINI_API_KEY is set, then OpenAI-compatible if OPENAI_API_KEY is set, otherwise Demo mode."
      >
        <Select id="providerMode" name="providerMode" defaultValue={settings.providerMode}>
          <option value="auto">Auto (recommended)</option>
          <option value="gemini">Google Gemini</option>
          <option value="openai">OpenAI-compatible vision model</option>
          <option value="mock">Demo mode (simulated, no AI)</option>
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Gemini model" htmlFor="model" hint="Any Gemini model with image input.">
          <Input id="model" name="model" defaultValue={settings.model} required maxLength={80} />
        </Field>
        <Field
          label="OpenAI-compatible model"
          htmlFor="openaiModel"
          hint="A vision model at OPENAI_BASE_URL, e.g. gpt-4o-mini."
        >
          <Input id="openaiModel" name="openaiModel" defaultValue={settings.openaiModel} required maxLength={80} />
        </Field>
      </div>
      <Field
        label={`Confidence threshold: ${Math.round(threshold * 100)}%`}
        htmlFor="confidenceThreshold"
        hint="Findings and verdicts below this are held for your review."
      >
        <input
          id="confidenceThreshold"
          name="confidenceThreshold"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          className="w-full accent-volt-500"
        />
      </Field>
      <Field label="Max upload size (MB)" htmlFor="maxUploadMb">
        <Input
          id="maxUploadMb"
          name="maxUploadMb"
          type="number"
          min={1}
          max={1024}
          step={1}
          defaultValue={settings.maxUploadMb}
          required
          className="sm:w-40"
        />
      </Field>
      <Field
        label="Inspection focus"
        htmlFor="inspectionFocus"
        hint="Added to every inspection prompt. Describe the project phase and what matters most."
      >
        <Textarea
          id="inspectionFocus"
          name="inspectionFocus"
          rows={4}
          maxLength={1000}
          defaultValue={settings.inspectionFocus}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" disabled={busy}>
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        Save settings
      </Button>
    </form>
  );
}
