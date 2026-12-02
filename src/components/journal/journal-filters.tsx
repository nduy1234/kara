import { SlidersHorizontal } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { DEFECT_STATUSES, JOURNAL_KIND_LABEL, JOURNAL_KINDS } from "@/lib/domain/types";
import type { JournalFilter } from "@/lib/services/journal";

/** GET form so filters live in the URL, can be shared, and work without JavaScript. */
export function JournalFilters({
  action,
  values,
  options,
  hideProject = false,
}: {
  action: string;
  values: JournalFilter;
  options: {
    projects: Array<{ id: string; name: string }>;
    tasks: Array<{ id: string; title: string; projectId: string }>;
    contractors: Array<{ id: string; name: string }>;
  };
  hideProject?: boolean;
}) {
  const tasks = values.projectId ? options.tasks.filter((t) => t.projectId === values.projectId) : options.tasks;
  return (
    <form
      action={action}
      method="get"
      className="grid grid-cols-1 gap-2 rounded-2xl border border-line bg-ink-850/70 p-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <p className="flex items-center gap-2 text-xs font-medium tracking-wide text-slate-300 sm:col-span-2 lg:col-span-4">
        <SlidersHorizontal className="size-3.5" aria-hidden /> Filter the record
      </p>
      {!hideProject && (
        <Select name="projectId" defaultValue={values.projectId ?? ""} aria-label="Project">
          <option value="">All projects</option>
          {options.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
      <Select name="defectId" defaultValue={values.defectId ?? ""} aria-label="Defect">
        <option value="">All defects</option>
        {tasks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </Select>
      <Select name="contractorId" defaultValue={values.contractorId ?? ""} aria-label="Contractor">
        <option value="">All contractors</option>
        {options.contractors.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select name="status" defaultValue={values.status ?? ""} aria-label="Task status">
        <option value="">Any task status</option>
        {DEFECT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {DEFECT_STATUS_LABEL[s]}
          </option>
        ))}
      </Select>
      <Select name="kind" defaultValue={values.kind ?? ""} aria-label="Event type">
        <option value="">All event types</option>
        {JOURNAL_KINDS.map((k) => (
          <option key={k} value={k}>
            {JOURNAL_KIND_LABEL[k]}
          </option>
        ))}
      </Select>
      <label className="flex items-center gap-2 text-xs text-slate-400">
        From
        <Input type="date" name="from" defaultValue={values.from ?? ""} aria-label="From date" />
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-400">
        To
        <Input type="date" name="to" defaultValue={values.to ?? ""} aria-label="To date" />
      </label>
      <Input
        name="q"
        defaultValue={values.q ?? ""}
        placeholder="Search messages and actors"
        aria-label="Search"
        maxLength={100}
      />
      <Select name="order" defaultValue={values.order} aria-label="Order">
        <option value="desc">Newest first</option>
        <option value="asc">Oldest first (chronological)</option>
      </Select>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
        <Button type="submit" variant="secondary" size="sm">
          Apply filters
        </Button>
        <ButtonLink href={action} variant="ghost" size="sm">
          Reset
        </ButtonLink>
      </div>
    </form>
  );
}
