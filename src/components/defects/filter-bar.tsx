import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { DEFECT_STATUSES, SEVERITIES, type Project } from "@/lib/domain/types";
import { humanize } from "@/lib/utils";
import { Select } from "@/components/ui/field";
import { Button, ButtonLink } from "@/components/ui/button";

/** Plain GET form so filters live in the URL and work without client JS. */
export function FilterBar({
  action,
  projects,
  values,
  showAll = false,
}: {
  action: string;
  projects: Project[];
  values: { status?: string; severity?: string; projectId?: string; all?: string };
  showAll?: boolean;
}) {
  return (
    <form action={action} method="get" className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <Select name="status" defaultValue={values.status ?? ""} aria-label="Status" className="sm:w-48">
        <option value="">All statuses</option>
        {DEFECT_STATUSES.map((s) => (
          <option key={s} value={s}>{DEFECT_STATUS_LABEL[s]}</option>
        ))}
      </Select>
      <Select name="severity" defaultValue={values.severity ?? ""} aria-label="Severity" className="sm:w-40">
        <option value="">All severities</option>
        {SEVERITIES.map((s) => (
          <option key={s} value={s}>{humanize(s)}</option>
        ))}
      </Select>
      <Select name="projectId" defaultValue={values.projectId ?? ""} aria-label="Project" className="sm:w-56">
        <option value="">All projects</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </Select>
      {showAll && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" name="all" value="1" defaultChecked={values.all === "1"} className="size-4 rounded border-slate-300 accent-brand-600" />
          Include low confidence
        </label>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="secondary">Apply</Button>
        <ButtonLink href={action} variant="ghost">Reset</ButtonLink>
      </div>
    </form>
  );
}
