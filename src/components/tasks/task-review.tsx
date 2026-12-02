"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleCheck, LoaderCircle, Sparkles, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import { PRIORITY_LABEL } from "@/lib/domain/coordinator";
import { PRIORITIES, type Contractor, type Defect, type Priority } from "@/lib/domain/types";
import { formatDate } from "@/lib/utils";

/**
 * Review an AI-generated task [repair-coordination 3.1]. Suggestions are pre-filled but nothing
 * is applied until the inspector clicks a button.
 */
export function TaskReview({
  task,
  contractors,
  recommended,
}: {
  task: Pick<
    Defect,
    | "id"
    | "recommendation"
    | "priority"
    | "dueDate"
    | "suggestedContractorId"
    | "suggestedDueDate"
    | "suggestedTrade"
    | "status"
  >;
  contractors: Contractor[];
  recommended: { priority: Priority; reasons: string[] };
}) {
  const router = useRouter();
  const toast = useToast();
  const [contractorId, setContractorId] = useState(task.suggestedContractorId ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? task.suggestedDueDate ?? "");
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [recommendation, setRecommendation] = useState(task.recommendation);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const suggested = contractors.find((c) => c.id === task.suggestedContractorId) ?? null;

  async function approve(assign: boolean) {
    setBusy(assign ? "assign" : "approve");
    setError(null);
    try {
      await api(
        `/api/defects/${task.id}/approve`,
        jsonInit("POST", {
          contractorId: assign ? contractorId || null : null,
          dueDate: dueDate || null,
          priority,
          recommendation: recommendation.trim() || undefined,
        }),
      );
      const who = contractors.find((c) => c.id === contractorId);
      toast({
        kind: "success",
        title: assign && who ? `Approved and assigned to ${who.company}` : "Task approved",
        body: "Recorded in the audit journal.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-volt-400/25 bg-volt-500/[0.06] p-3 text-xs">
        <p className="flex items-center gap-1.5 font-semibold text-volt-200">
          <Sparkles className="size-3.5" aria-hidden /> Coordinator suggestion
        </p>
        <ul className="mt-1.5 space-y-0.5 text-slate-300">
          <li>
            Trade: <span className="text-white">{task.suggestedTrade}</span>
            {suggested ? (
              <>
                {" "}
                · Contractor: <span className="text-white">{suggested.company}</span>
              </>
            ) : (
              " · no matching contractor on file"
            )}
          </li>
          <li>
            Priority: <span className="text-white">{PRIORITY_LABEL[recommended.priority]}</span> (
            {recommended.reasons.join(", ")})
          </li>
          {task.suggestedDueDate && (
            <li>
              Due: <span className="text-white">{formatDate(task.suggestedDueDate)}</span>
            </li>
          )}
        </ul>
        <p className="mt-1.5 text-slate-400">
          Suggestions are pre-filled below. Nothing is assigned or sent until you approve.
        </p>
      </div>

      <Field label="Suggested corrective action" htmlFor="rec" hint="Edit before approving if needed.">
        <Textarea
          id="rec"
          rows={3}
          maxLength={1000}
          value={recommendation}
          onChange={(e) => setRecommendation(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <Field label="Contractor" htmlFor="review-contractor">
          <Select id="review-contractor" value={contractorId} onChange={(e) => setContractorId(e.target.value)}>
            <option value="">Choose a contractor</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company} · {c.trade}
                {c.id === task.suggestedContractorId ? " (suggested)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="review-due">
          <Input id="review-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Priority" htmlFor="review-priority">
        <Select id="review-priority" value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
              {p === recommended.priority ? " (recommended)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-col gap-2">
        <Button onClick={() => approve(true)} disabled={busy !== null || !contractorId}>
          {busy === "assign" ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <UserCheck className="size-4" aria-hidden />
          )}
          Approve and assign
        </Button>
        <Button variant="secondary" onClick={() => approve(false)} disabled={busy !== null}>
          {busy === "approve" ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <CircleCheck className="size-4" aria-hidden />
          )}
          Approve without assigning
        </Button>
      </div>
      <FormError message={error} />
    </div>
  );
}
