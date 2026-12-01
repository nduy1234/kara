import Link from "next/link";
import { CircleCheck, ClipboardList, Clock, ScanSearch, ShieldCheck, Upload } from "lucide-react";
import { InspectionStatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { SEVERITIES } from "@/lib/domain/types";
import { getDashboard } from "@/lib/services/dashboard";
import { formatDate, formatDateTime, humanize, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";

const severityBar = { critical: "bg-red-500", major: "bg-amber-500", minor: "bg-sky-500" } as const;

export default async function DashboardPage() {
  const d = await getDashboard();
  const maxSeverity = Math.max(1, ...SEVERITIES.map((s) => d.bySeverity[s]));
  const maxLoad = Math.max(1, ...d.contractorLoad.map((c) => c.open));

  return (
    <>
      <PageHeader
        eyebrow="Executive Dashboard"
        title="Portfolio quality overview"
        description="Open risk, repair progress, and contractor workload across every inspected project."
        actions={
          <ButtonLink href="/inspections">
            <Upload className="size-4" aria-hidden /> New inspection
          </ButtonLink>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inspections" value={d.totals.inspections} icon={ScanSearch} hint="Walkthrough videos analyzed" />
        <StatCard
          label="Open defects"
          value={d.totals.openDefects}
          icon={ClipboardList}
          accent="text-amber-700 bg-amber-50"
          hint={d.totals.overdue ? `${d.totals.overdue} overdue` : "None overdue"}
        />
        <StatCard
          label="Awaiting verification"
          value={d.totals.awaitingVerification}
          icon={Clock}
          accent="text-violet-700 bg-violet-50"
          hint="Contractor reports fixed"
        />
        <StatCard
          label="Verified repairs"
          value={d.totals.verified}
          icon={CircleCheck}
          accent="text-emerald-700 bg-emerald-50"
          hint={d.passRate === null ? "No verifications yet" : `${percent(d.passRate)} AI pass rate`}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Open defects by severity" />
          <CardBody className="space-y-4">
            {SEVERITIES.map((s) => (
              <div key={s}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-slate-700">{humanize(s)}</span>
                  <span className="tabular-nums text-slate-500">{d.bySeverity[s]}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-slate-100">
                  <div
                    className={`h-2 rounded-full ${severityBar[s]}`}
                    style={{ width: `${(d.bySeverity[s] / maxSeverity) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Contractor workload" action={<Link href="/contractors" className="text-sm font-medium text-brand-600 hover:text-brand-700">View all</Link>} />
          <CardBody className="space-y-4">
            {d.contractorLoad.length === 0 && <p className="text-sm text-slate-500">No contractors yet.</p>}
            {d.contractorLoad.map((c) => (
              <div key={c.id}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-slate-700">{c.company}</span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    {c.open} open{c.overdue ? <span className="text-red-600"> · {c.overdue} overdue</span> : null}
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-slate-100">
                  <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(c.open / maxLoad) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Repair verification" />
          <CardBody>
            <div className="flex items-center gap-4">
              <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
                <ShieldCheck className="size-6" aria-hidden />
              </span>
              <div>
                <p className="text-3xl font-semibold text-slate-900">{d.passRate === null ? "—" : percent(d.passRate)}</p>
                <p className="text-sm text-slate-500">
                  First-pass verification rate across {d.verificationCount} AI check{d.verificationCount === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <ButtonLink href="/verification" variant="secondary" className="mt-5 w-full">
              Open verification queue ({d.totals.awaitingVerification})
            </ButtonLink>
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent inspections" action={<Link href="/inspections" className="text-sm font-medium text-brand-600 hover:text-brand-700">View all</Link>} />
          <ul className="divide-y divide-slate-100">
            {d.recentInspections.map((i) => (
              <li key={i.id}>
                <Link href={`/inspections/${i.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{i.title}</p>
                    <p className="text-xs text-slate-500">{formatDate(i.createdAt)} · {i.location || "No location"}</p>
                  </div>
                  <InspectionStatusBadge status={i.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Latest activity" action={<Link href="/audit" className="text-sm font-medium text-brand-600 hover:text-brand-700">Audit journal</Link>} />
          <ul className="divide-y divide-slate-100">
            {d.recentAudit.map((e) => (
              <li key={e.id} className="px-5 py-3">
                <p className="text-sm text-slate-800">{e.message}</p>
                <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(e.at)} · {e.actor}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
