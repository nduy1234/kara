import Link from "next/link";
import { KIND_STYLE } from "@/components/audit/activity";
import { StatusBadge } from "@/components/ui/badge";
import { JOURNAL_KIND_LABEL, type AuditEvent, type DefectStatus } from "@/lib/domain/types";
import { evidencePath, isSampleImage } from "@/lib/media";
import { cn } from "@/lib/utils";

export interface TimelineLookups {
  projects: Map<string, string>;
  tasks: Map<string, { title: string; status: DefectStatus }>;
  contractors: Map<string, string>;
  inspections: Map<string, string>;
}

function dayLabel(day: string) {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function groupByDay(events: AuditEvent[]) {
  const groups: Array<{ day: string; events: AuditEvent[] }> = [];
  for (const e of events) {
    const day = e.at.slice(0, 10);
    const g = groups.at(-1);
    if (g && g.day === day) g.events.push(e);
    else groups.push({ day, events: [e] });
  }
  return groups;
}

/** The living inspection record: day-grouped, hash-labeled, with links and evidence thumbnails. */
export function JournalTimeline({ events, lookups }: { events: AuditEvent[]; lookups: TimelineLookups }) {
  return (
    <div className="space-y-8">
      {groupByDay(events).map((g) => (
        <section key={g.day} aria-labelledby={`day-${g.day}`}>
          <h3
            id={`day-${g.day}`}
            className="sticky top-14 z-10 mb-4 inline-flex items-center gap-2 rounded-full bg-ink-800/95 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-200 uppercase ring-1 ring-line backdrop-blur lg:top-2"
          >
            {dayLabel(g.day)}
            <span className="font-normal text-slate-500 normal-case">
              {g.events.length} event{g.events.length === 1 ? "" : "s"}
            </span>
          </h3>
          <ol className="relative ml-4 border-l border-line pl-6">
            {g.events.map((e) => {
              const style = KIND_STYLE[e.kind] ?? KIND_STYLE.admin;
              const Icon = style.icon;
              const task = e.defectId ? lookups.tasks.get(e.defectId) : undefined;
              const time = new Date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
              return (
                <li key={e.id} id={`e${e.seq}`} className="relative min-w-0 pb-6 last:pb-0">
                  <span
                    className={cn(
                      "absolute top-0 -left-[41px] grid size-8 place-items-center rounded-full bg-ink-900 ring-1 ring-inset",
                      style.tone,
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  <article className="min-w-0 rounded-xl border border-line bg-ink-900/50 p-3.5 transition-colors hover:border-line-strong">
                    <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span
                        className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", style.tone)}
                      >
                        {JOURNAL_KIND_LABEL[e.kind]}
                      </span>
                      <time dateTime={e.at} className="text-slate-300 tabular-nums">
                        {time}
                      </time>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-300">{e.actor}</span>
                      <a
                        href={`#e${e.seq}`}
                        className="ml-auto font-mono text-[10px] text-slate-500 hover:text-slate-300"
                        title={`Hash ${e.hash}\nPrevious ${e.prevHash}`}
                      >
                        #{e.seq} · {e.hash.slice(0, 10)}
                      </a>
                    </header>
                    <p className="mt-2 text-sm leading-6 text-slate-100 [overflow-wrap:anywhere]">{e.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {e.projectId && lookups.projects.get(e.projectId) && (
                        <Link
                          href={`/projects/${e.projectId}`}
                          className="rounded-md bg-white/[0.04] px-2 py-0.5 text-slate-300 ring-1 ring-line hover:text-white"
                        >
                          {lookups.projects.get(e.projectId)}
                        </Link>
                      )}
                      {e.inspectionId && !e.defectId && lookups.inspections.get(e.inspectionId) && (
                        <Link
                          href={`/inspections/${e.inspectionId}`}
                          className="rounded-md bg-white/[0.04] px-2 py-0.5 text-slate-300 ring-1 ring-line hover:text-white"
                        >
                          {lookups.inspections.get(e.inspectionId)}
                        </Link>
                      )}
                      {task && (
                        <Link
                          href={`/defects/${e.defectId}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-0.5 text-slate-300 ring-1 ring-line hover:text-white"
                        >
                          {task.title}
                          <StatusBadge status={task.status} />
                        </Link>
                      )}
                      {e.contractorId && lookups.contractors.get(e.contractorId) && (
                        <Link
                          href={`/audit?contractorId=${e.contractorId}`}
                          className="rounded-md bg-white/[0.04] px-2 py-0.5 text-slate-300 ring-1 ring-line hover:text-white"
                        >
                          {lookups.contractors.get(e.contractorId)}
                        </Link>
                      )}
                    </div>
                    {e.media.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {e.media.map((m) => (
                          <li key={m.fileName + m.label}>
                            <a
                              href={evidencePath(m.fileName)}
                              target="_blank"
                              rel="noreferrer"
                              className="group block w-32"
                              title={m.sha256 ? `SHA-256 ${m.sha256}` : undefined}
                            >
                              <span className="relative block aspect-video overflow-hidden rounded-md bg-ink-800 ring-1 ring-line group-hover:ring-volt-400/60">
                                <img
                                  src={evidencePath(m.fileName)}
                                  alt={m.label}
                                  loading="lazy"
                                  className="size-full object-cover"
                                />
                                {isSampleImage(m.fileName) && (
                                  <span className="absolute top-0.5 left-0.5 rounded bg-amber-400/90 px-1 text-[8px] font-bold text-ink-950">
                                    SAMPLE
                                  </span>
                                )}
                              </span>
                              <span className="mt-1 block truncate text-[10px] text-slate-400">{m.label}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
