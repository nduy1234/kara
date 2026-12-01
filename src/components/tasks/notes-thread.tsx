"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoaderCircle, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import type { TaskNote } from "@/lib/domain/types";
import { formatDateTime } from "@/lib/utils";

export function NotesThread({ taskId, notes }: { taskId: string; notes: TaskNote[] }) {
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/defects/${taskId}/notes`, jsonInit("POST", { text: text.trim() }));
      setText("");
      toast({ kind: "success", title: "Note added" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the note.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {notes.length === 0 ? (
        <p className="text-sm text-slate-400">No notes yet.</p>
      ) : (
        <ol className="space-y-3">
          {[...notes].reverse().map((n) => (
            <li key={n.id} className="rounded-xl bg-white/[0.03] p-3">
              <p className="text-sm whitespace-pre-wrap text-slate-200">{n.text}</p>
              <p className="mt-1 text-xs text-slate-400">
                {n.author} · {formatDateTime(n.at)}
              </p>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={onSubmit} className="space-y-2">
        <Textarea
          aria-label="New note"
          rows={2}
          maxLength={2000}
          placeholder="Add a note for the team"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" size="sm" variant="secondary" disabled={busy || !text.trim()}>
          {busy ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <MessageSquarePlus className="size-3.5" aria-hidden />
          )}{" "}
          Add note
        </Button>
        <FormError message={error} />
      </form>
    </div>
  );
}
