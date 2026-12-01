"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import { PRIORITY_LABEL } from "@/lib/domain/coordinator";
import { DEFECT_STATUS_LABEL, nextStatuses, requiresReason } from "@/lib/domain/status";
import {
  PRIORITIES,
  SEVERITIES,
  type Contractor,
  type Defect,
  type DefectStatus,
  type Priority,
} from "@/lib/domain/types";
import { isSafetyCritical } from "@/lib/domain/verification";
import { humanize } from "@/lib/utils";

const ACTION_LABEL: Partial<Record<DefectStatus, string>> = {
  in_progress: "Mark in progress",
  repair_submitted: "Contractor submitted repair",
  dismissed: "Dismiss as false positive",
  awaiting_review: "Back to review",
  assigned: "Send back to contractor",
  unresolved: "Mark unresolved",
  visually_verified: "Mark visually verified",
  requires_human_review: "Flag for human review",
};

/** Edit an approved task and move it through the workflow [repair-coordination 3]. */
export function TaskControls({
  task,
  contractors,
  reviewMode = false,
  hasVerification = false,
}: {
  task: Defect;
  contractors: Contractor[];
  reviewMode?: boolean;
  /** True when the task has a verification; its human decision is then made in the decision panel. */
  hasVerification?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [contractorId, setContractorId] = useState(task.contractorId ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [recommendation, setRecommendation] = useState(task.recommendation);
  const [pending, setPending] = useState<DefectStatus | null>(null);
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const safetyCritical = isSafetyCritical(task);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function patch(key: string, payload: Record<string, unknown>, success: string) {
    setBusy(key);
    setError(null);
    try {
      await api(`/api/defects/${task.id}`, jsonInit("PATCH", payload));
      toast({ kind: "success", title: success, body: "Recorded in the audit journal." });
      setPending(null);
      setReason("");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update failed.";
      setError(message);
      toast({ kind: "error", title: "Update failed", body: message });
    } finally {
      setBusy(null);
    }
  }

  const locked = task.status === "visually_verified";
  // In review mode, assignment happens through the approval form.
  const decidedOnVerification =
    hasVerification && task.status === "requires_human_review"
      ? (s: DefectStatus) => s === "visually_verified" || s === "unresolved"
      : () => false;
  const transitions = nextStatuses(task.status).filter(
    (s) =>
      !decidedOnVerification(s) &&
      ((s !== "verification_pending" && s !== "assigned") || (s === "assigned" && !!task.contractorId && !reviewMode)),
  );
  const assignmentUnchanged = contractorId === (task.contractorId ?? "") && dueDate === (task.dueDate ?? "");

  return (
    <div className="space-y-5">
      {!reviewMode && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field label="Assigned contractor" htmlFor="contractor">
              <Select
                id="contractor"
                value={contractorId}
                onChange={(e) => setContractorId(e.target.value)}
                disabled={locked}
              >
                <option value="">Unassigned</option>
                {contractors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company} · {c.trade}
                    {c.id === task.suggestedContractorId ? " (suggested)" : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due date" htmlFor="due">
              <Input
                id="due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={locked}
              />
            </Field>
          </div>
          <Button
            className="w-full"
            disabled={locked || busy !== null || assignmentUnchanged}
            onClick={() =>
              patch(
                "assign",
                { contractorId: contractorId || null, dueDate: dueDate || null },
                contractorId ? "Assignment saved" : "Contractor removed",
              )
            }
          >
            {busy === "assign" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Save assignment and deadline
          </Button>
        </>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <Field label="Priority" htmlFor="priority">
          <Select
            id="priority"
            value={task.priority}
            disabled={locked || busy !== null}
            onChange={(e) =>
              patch(
                "priority",
                { priority: Number(e.target.value) },
                `Priority set to ${PRIORITY_LABEL[Number(e.target.value) as Priority]}`,
              )
            }
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Severity" htmlFor="severity">
          <Select
            id="severity"
            value={task.severity}
            disabled={locked || busy !== null}
            onChange={(e) =>
              patch("severity", { severity: e.target.value }, `Severity set to ${humanize(e.target.value)}`)
            }
          >
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {!reviewMode && (
        <>
          <Field label="Corrective action" htmlFor="recommendation">
            <Textarea
              id="recommendation"
              rows={3}
              maxLength={1000}
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              disabled={locked}
            />
          </Field>
          {recommendation.trim() !== task.recommendation && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy !== null || !recommendation.trim()}
              onClick={() => patch("rec", { recommendation: recommendation.trim() }, "Corrective action updated")}
            >
              Save corrective action
            </Button>
          )}
        </>
      )}

      {transitions.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium tracking-wide text-slate-300">Move to</p>
          <div className="flex flex-wrap gap-2">
            {transitions.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === "dismissed" ? "ghost" : "secondary"}
                disabled={busy !== null}
                aria-pressed={pending === s}
                onClick={() =>
                  requiresReason(task.status, s)
                    ? setPending(s)
                    : patch(s, { status: s }, `Moved to ${DEFECT_STATUS_LABEL[s]}`)
                }
              >
                {busy === s && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />}
                {ACTION_LABEL[s] ?? DEFECT_STATUS_LABEL[s]}
              </Button>
            ))}
          </div>
          {pending && (
            <div className="mt-3 space-y-2 rounded-xl border border-line bg-ink-900/60 p-3">
              <Field
                label={`Reason for "${DEFECT_STATUS_LABEL[pending]}"`}
                htmlFor="reason"
                hint="Saved as a task note and in the audit journal."
              >
                <Textarea
                  id="reason"
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              {pending === "visually_verified" && safetyCritical && (
                <label className="flex items-start gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 rounded border-line-strong accent-volt-500"
                  />
                  This is a safety-critical repair. I understand PhantomInspect does not certify code compliance or
                  safety, and that this sign-off is my decision.
                </label>
              )}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={
                    !reason.trim() || busy !== null || (pending === "visually_verified" && safetyCritical && !ack)
                  }
                  onClick={() =>
                    patch(
                      pending,
                      { status: pending, reason: reason.trim(), acknowledgeSafety: ack },
                      `Moved to ${DEFECT_STATUS_LABEL[pending]}`,
                    )
                  }
                >
                  Confirm
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
