"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/field";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import type { DefectStatus } from "@/lib/domain/types";

/** Choose any existing defect to verify [repair-verification 1.1]. */
export function DefectPicker({
  choices,
  selectedId,
}: {
  choices: Array<{ id: string; title: string; status: DefectStatus; canVerify: boolean }>;
  selectedId: string | null;
}) {
  const router = useRouter();
  const ready = choices.filter((c) => c.canVerify);
  const other = choices.filter((c) => !c.canVerify);
  return (
    <Select
      aria-label="Choose a defect to verify"
      value={selectedId ?? ""}
      onChange={(e) => e.target.value && router.push(`/verification?defect=${e.target.value}`)}
    >
      <option value="">Choose a defect…</option>
      <optgroup label="Ready to verify">
        {ready.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title} · {DEFECT_STATUS_LABEL[c.status]}
          </option>
        ))}
      </optgroup>
      <optgroup label="Other tasks (view history only)">
        {other.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title} · {DEFECT_STATUS_LABEL[c.status]}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}
