import { SlidersHorizontal } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { CATEGORY_LABEL, DEFECT_CATEGORIES, DEFECT_STATUSES, SEVERITIES, type Project } from "@/lib/domain/types";
import { humanize } from "@/lib/utils";

/** Plain GET form so filters live in the URL and work without client JS. */
export function FilterBar({
  action,
  projects,
  values,
  showAll = false,
  extra,
}: {
  action: string;
  projects: Project[];
  values: { status?: string; severity?: string; category?: string; projectId?: string; all?: string; sort?: string };
  showAll?: boolean;
  extra?: Record<string, string | undefined>;
}) {
  return (
    <form
      action={action}
      method="get"
      className="flex flex-col gap-2 rounded-2xl border border-line bg-ink-850/70 p-3 sm:flex-row sm:flex-wrap sm:items-center"
    >
      <SlidersHorizontal className="ml-1 hidden size-4 text-slate-400 sm:block" aria-hidden />
      <Select name="status" defaultValue={values.status ?? ""} aria-label="Status" className="sm:w-48">
        <option value="">All statuses</option>
        {DEFECT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {DEFECT_STATUS_LABEL[s]}
          </option>
        ))}
      </Select>
      <Select name="severity" defaultValue={values.severity ?? ""} aria-label="Severity" className="sm:w-40">
        <option value="">All severities</option>
        {SEVERITIES.map((s) => (
          <option key={s} value={s}>
            {humanize(s)}
          </option>
        ))}
      </Select>
      <Select name="category" defaultValue={values.category ?? ""} aria-label="Category" className="sm:w-52">
        <option value="">All categories</option>
        {DEFECT_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABEL[c]}
          </option>
        ))}
      </Select>
      <Select name="projectId" defaultValue={values.projectId ?? ""} aria-label="Project" className="sm:w-56">
        <option value="">All projects</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      {showAll && (
        <label className="flex items-center gap-2 px-1 text-sm text-slate-300">
          <input
            type="checkbox"
            name="all"
            value="1"
            defaultChecked={values.all === "1"}
            className="size-4 rounded border-line-strong accent-volt-500"
          />
          Include low confidence
        </label>
      )}
      {extra && Object.entries(extra).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="flex gap-2 sm:ml-auto">
        <Button type="submit" variant="secondary" size="sm">
          Apply
        </Button>
        <ButtonLink href={action} variant="ghost" size="sm">
          Reset
        </ButtonLink>
      </div>
    </form>
  );
}
