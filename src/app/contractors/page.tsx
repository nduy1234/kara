import Link from "next/link";
import { Mail, Users } from "lucide-react";
import { ContractorForm } from "@/components/contractors/contractor-form";
import { Badge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listContractors } from "@/lib/services/contractors";
import { formatDate, isOverdue } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contractors" };

export default async function ContractorsPage() {
  const contractors = await listContractors();
  return (
    <>
      <PageHeader
        eyebrow="Contractor & Repair Coordination"
        title="Contractors"
        description="Who owns each repair, what is due, and what is overdue."
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {contractors.length === 0 && (
            <Card><EmptyState icon={Users} title="No contractors yet" description="Add a contractor to start assigning punch list items." /></Card>
          )}
          {contractors.map((c) => (
            <Card key={c.id}>
              <CardHeader
                title={`${c.company}`}
                description={
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    {c.name} · {c.trade} ·
                    <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-brand-600 hover:text-brand-700">
                      <Mail className="size-3" aria-hidden />{c.email}
                    </a>
                  </span>
                }
                action={
                  <div className="flex gap-1.5">
                    <Badge tone="brand">{c.open.length} open</Badge>
                    {c.overdue > 0 && <Badge tone="red">{c.overdue} overdue</Badge>}
                    <Badge tone="green">{c.verified} verified</Badge>
                  </div>
                }
              />
              {c.open.length === 0 ? (
                <CardBody><p className="text-sm text-slate-500">No open assignments.</p></CardBody>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {c.open.map((d) => (
                    <li key={d.id}>
                      <Link href={`/defects/${d.id}`} className="flex flex-col gap-2 px-5 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm font-medium text-slate-900">{d.title}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          <SeverityBadge severity={d.severity} />
                          <StatusBadge status={d.status} />
                          <span className={isOverdue(d.dueDate) ? "text-xs font-medium text-red-600" : "text-xs text-slate-500"}>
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
          <CardHeader title="Add contractor" />
          <CardBody><ContractorForm /></CardBody>
        </Card>
      </div>
    </>
  );
}
