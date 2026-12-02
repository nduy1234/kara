"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, jsonInit } from "@/lib/api-client";
import type { Verdict } from "@/lib/domain/types";

/**
 * Human decision on a verification [repair-verification 4]. Safety-critical approvals need an
 * explicit acknowledgment that a qualified person is responsible for the sign-off.
 */
export function HumanDecision({
  verificationId,
  aiVerdict,
  safetyCritical,
  pending,
  current = null,
}: {
  verificationId: string;
  aiVerdict: Verdict;
  safetyCritical: boolean;
  pending: boolean;
  /** Current task outcome; the matching button is hidden. */
  current?: "visually_verified" | "unresolved" | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState<Verdict | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(verdict: Verdict) {
    setBusy(verdict);
    setError(null);
    try {
      await api(
        `/api/verifications/${verificationId}/override`,
        jsonInit("POST", { verdict, reason: reason.trim(), acknowledgeSafety: ack }),
      );
      toast({
        kind: "success",
        title:
          verdict === "verified"
            ? "Marked visually verified"
            : verdict === "not_fixed"
              ? "Marked unresolved"
              : "Kept for human review",
        body: "Your decision is recorded in the audit journal.",
      });
      setReason("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the decision.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        {pending
          ? safetyCritical && aiVerdict === "verified"
            ? "The comparison suggests the defect was addressed, but this repair is safety-critical. A person must approve it."
            : "The evidence was not enough for an automatic outcome. Review the comparison and decide."
          : "You can change this outcome if you disagree. Your decision is final and recorded."}
      </p>
      <Field
        label="Reason"
        htmlFor={`reason-${verificationId}`}
        hint="Required. Saved as a task note and in the audit journal."
      >
        <Textarea
          id={`reason-${verificationId}`}
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What you checked and how"
        />
      </Field>
      {safetyCritical && current !== "visually_verified" && (
        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 rounded border-line-strong accent-volt-500"
          />
          I understand PhantomInspect does not certify code compliance or safety, and that marking this safety-critical
          repair visually verified is my decision, based on my own or a qualified professional&apos;s review.
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {current !== "visually_verified" && (
          <Button
            size="sm"
            onClick={() => decide("verified")}
            disabled={busy !== null || !reason.trim() || (safetyCritical && !ack)}
          >
            {busy === "verified" ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <CircleCheck className="size-3.5" aria-hidden />
            )}
            Approve as visually verified
          </Button>
        )}
        {current !== "unresolved" && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => decide("not_fixed")}
            disabled={busy !== null || !reason.trim()}
          >
            {busy === "not_fixed" ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <CircleAlert className="size-3.5" aria-hidden />
            )}
            Mark unresolved
          </Button>
        )}
      </div>
      <FormError message={error} />
    </div>
  );
}
