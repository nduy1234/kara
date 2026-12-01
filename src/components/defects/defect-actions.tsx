"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { api, jsonInit } from "@/lib/api-client";
import { DEFECT_STATUS_LABEL, nextStatuses } from "@/lib/domain/status";
import { SEVERITIES, type Contractor, type Defect, type DefectStatus } from "@/lib/domain/types";
import { humanize } from "@/lib/utils";

const ACTION_LABEL: Partial<Record<DefectStatus, string>> = {
  in_progress: "Mark in progress",
  ready_for_verification: "Contractor reports fixed",
  dismissed: "Dismiss as false positive",
  open: "Reopen",
  assigned: "Back to assigned",
};

/** Assignment, severity, and status controls for one defect [defect-detection-evidence 5; punch-list-coordination 3, 5]. */
export function DefectActions({ defect, contractors }: { defect: Defect; contractors: Contractor[] }) {
  const router = useRouter();
  const [contractorId, setContractorId] = useState(defect.contractorId ?? "");
  const [dueDate, setDueDate] = useState(defect.dueDate ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function patch(key: string, payload: Record<string, unknown>) {
    setBusy(key);
    setError(null);
    try {
      await api(`/api/defects/${defect.id}`, jsonInit("PATCH", payload));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(null);
    }
  }

  const locked = defect.status === "verified";
  // "verified" only comes from a repair verification; open → assigned happens by saving a contractor.
  const transitions = nextStatuses(defect.status).filter(
    (s) => s !== "verified" && !(s === "assigned" && defect.status === "open"),
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Contractor" htmlFor="contractor">
          <Select id="contractor" value={contractorId} onChange={(e) => setContractorId(e.target.value)} disabled={locked}>
            <option value="">Unassigned</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.company}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="due">
          <Input id="due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} disabled={locked} />
        </Field>
      </div>
      <Button
        variant="secondary"
        disabled={locked || busy !== null || (contractorId === (defect.contractorId ?? "") && dueDate === (defect.dueDate ?? ""))}
        onClick={() => patch("assign", { contractorId: contractorId || null, dueDate: dueDate || null })}
      >
        {busy === "assign" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        Save assignment
      </Button>

      <Field label="Severity" htmlFor="severity">
        <Select
          id="severity"
          value={defect.severity}
          disabled={locked || busy !== null}
          onChange={(e) => patch("severity", { severity: e.target.value })}
        >
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
      </Field>

      {transitions.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Move to</p>
          <div className="flex flex-wrap gap-2">
            {transitions.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === "dismissed" ? "ghost" : "secondary"}
                disabled={busy !== null}
                onClick={() => patch(s, { status: s })}
              >
                {busy === s && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                {ACTION_LABEL[s] ?? DEFECT_STATUS_LABEL[s]}
              </Button>
            ))}
          </div>
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
