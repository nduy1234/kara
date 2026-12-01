"use client";

import { useState } from "react";
import { Copy, Mail, MessageSquareText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";

/**
 * Draft a follow-up for the inspector to send themselves [repair-coordination 5.1].
 * PhantomInspect never sends it; "Open in email app" hands it to the user's own mail client.
 */
export function ReminderDraft({ taskId, label = "Draft follow-up" }: { taskId: string; label?: string }) {
  const toast = useToast();
  const [draft, setDraft] = useState<{ to: string; subject: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      setDraft(await api(`/api/defects/${taskId}/reminder`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not draft a follow-up.");
    }
  }

  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(`To: ${draft.to}\nSubject: ${draft.subject}\n\n${draft.body}`);
      toast({ kind: "success", title: "Copied to clipboard", body: "Paste it into your own email or messaging app." });
    } catch {
      toast({ kind: "error", title: "Copy failed", body: "Select the text and copy it manually." });
    }
  }

  if (!draft) {
    return (
      <div>
        <Button size="sm" variant="secondary" onClick={load}>
          <MessageSquareText className="size-3.5" aria-hidden /> {label}
        </Button>
        <FormError message={error} />
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-line bg-ink-900/70 p-3">
      <div className="flex items-start justify-between gap-2 text-xs">
        <p className="text-slate-400">
          Draft only. PhantomInspect does not send messages.
          <br />
          <span className="text-slate-300">To:</span> {draft.to} · <span className="text-slate-300">Subject:</span>{" "}
          {draft.subject}
        </p>
        <button
          type="button"
          onClick={() => setDraft(null)}
          className="rounded p-0.5 text-slate-400 hover:text-white"
          aria-label="Close draft"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <pre className="max-h-48 overflow-auto rounded-lg bg-black/30 p-3 font-sans text-xs whitespace-pre-wrap text-slate-200">
        {draft.body}
      </pre>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={copy}>
          <Copy className="size-3.5" aria-hidden /> Copy
        </Button>
        <a
          href={`mailto:${draft.to}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}
          className="inline-flex h-8 items-center gap-2 rounded-lg border border-line-strong bg-ink-800 px-3 text-xs font-medium text-slate-100 hover:bg-ink-750"
        >
          <Mail className="size-3.5" aria-hidden /> Open in my email app
        </a>
      </div>
    </div>
  );
}
