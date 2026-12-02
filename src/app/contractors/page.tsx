import Link from "next/link";
import { Mail } from "lucide-react";
import { ContractorForm } from "@/components/contractors/contractor-form";
import { Badge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listContractors } from "@/lib/services/contractors";
import { cn, formatDate, isOverdue } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contractors" };

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default async function ContractorsPage() {
  const contractors = await listContractors();
  return (
    <>
      <PageHeader
        eyebrow="Contractor & repair coordination"
        title="Contractors"
        description="Who owns each repair, what is due, and what is overdue."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {contractors.length === 0 && (
            <Card>
              <EmptyState
                title="No contractors yet."
                description="Add a contractor to start assigning punch list items."
              />
            </Card>
          )}
          {contractors.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4">
                <span className="grid grid-cols-1 size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-volt-500/30 to-ink-700 font-display text-sm font-semibold text-white ring-1 ring-volt-400/30">
                  {initials(c.company)}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-base font-semibold text-white">{c.company}</h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    {c.name} · {c.trade} ·
                    <a
                      href={`mailto:${c.email}`}
                      className="inline-flex items-center gap-1 text-volt-300 hover:text-volt-200"
                    >
                      <Mail className="size-3" aria-hidden />
                      {c.email}
                    </a>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link
                    href={`/audit?contractorId=${c.id}&order=asc`}
                    className="mr-1 text-xs font-medium text-volt-300 hover:text-volt-200"
                  >
                    History
                  </Link>
                  <Badge tone="volt">{c.open.length} open</Badge>
                  {c.overdue > 0 && (
                    <Badge tone="rose" dot>
                      {c.overdue} overdue
                    </Badge>
                  )}
                  <Badge tone="emerald">{c.verified} verified</Badge>
                </div>
              </div>
              {c.open.length === 0 ? (
                <CardBody>
                  <p className="text-sm text-slate-400">No open assignments.</p>
                </CardBody>
              ) : (
                <ul className="divide-y divide-line">
                  {c.open.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/defects/${d.id}`}
                        className="flex flex-col gap-2 px-5 py-3 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <span className="text-sm font-medium text-white">{d.title}</span>
                        <span className="flex shrink-0 flex-wrap items-center gap-2">
                          <SeverityBadge severity={d.severity} />
                          <StatusBadge status={d.status} />
                          <span
                            className={cn(
                              "text-xs tabular-nums",
                              isOverdue(d.dueDate) ? "font-semibold text-rose-300" : "text-slate-400",
                            )}
                          >
                            Due {formatDate(d.dueDate)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
        <Card className="h-fit">
          <CardHeader title="Add contractor" description="Name, company, trade, and email" />
          <CardBody>
            <ContractorForm />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
