import Link from "next/link";
import { ArrowUpRight, CircleCheck, ClipboardList, Clock, PlayCircle, Plus, TriangleAlert } from "lucide-react";
import { ActivityFeed } from "@/components/audit/activity";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { InspectionStatusBadge, STATUS_COLOR } from "@/components/ui/badge";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardLink } from "@/components/ui/card";
import { DonutChart, MiniBar, ProgressRing, SegmentBar, TrendChart } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { WorkflowPipeline } from "@/components/dashboard/workflow-pipeline";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { dashboardMessage } from "@/lib/phantom";
import { getDashboard } from "@/lib/services/dashboard";
import { formatDate, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";

const SEVERITY_COLORS = { critical: "#fb7185", major: "#fbbf24", minor: "#818cf8" } as const;

export default async function DashboardPage() {
  const d = await getDashboard();
  const message = dashboardMessage({ ...d.totals, topCritical: d.topCritical });
  const maxLoad = Math.max(1, ...d.contractorLoad.map((c) => c.open));
  const found14 = d.trend.reduce((s, x) => s + x.found, 0);
  const resolved14 = d.trend.reduce((s, x) => s + x.resolved, 0);
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <>
      <PageHeader
        eyebrow={today}
        title="Quality command center"
        description="From construction video to verified repairs: what needs you now, and where every defect stands."
        actions={
          <>
            <ButtonLink href="/demo" variant="secondary">
              <PlayCircle className="size-4" aria-hidden /> Guided demo
            </ButtonLink>
            <ButtonLink href="/inspections">
              <Plus className="size-4" aria-hidden /> New inspection
            </ButtonLink>
          </>
        }
      />

      <WorkflowPipeline
        c={{
          inspections: d.totals.inspections,
          toReview: d.byStatus.detected + d.byStatus.awaiting_review + d.byStatus.requires_human_review,
          open: d.totals.openDefects,
          inRepair: d.byStatus.assigned + d.byStatus.in_progress + d.byStatus.unresolved,
          toVerify: d.totals.awaitingVerification,
          verified: d.totals.verified,
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <PhantomCallout message={message} className="lg:col-span-2" />
        <Card className="animate-fade-up">
          <CardBody className="flex h-full items-center gap-5">
            <ProgressRing value={d.repairProgress} label="Repair progress" sublabel="verified" />
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">Repair progress</p>
              <p className="mt-1 text-sm text-slate-300">
                <span className="font-semibold text-white">{d.totals.verified}</span> of{" "}
                <span className="font-semibold text-white">{d.totals.verified + d.totals.openDefects}</span> actionable
                defects verified.
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Verification pass rate {d.passRate === null ? "—" : percent(d.passRate)} over {d.verificationCount}{" "}
                check
                {d.verificationCount === 1 ? "" : "s"}
              </p>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Critical open"
          value={d.totals.criticalOpen}
          icon={TriangleAlert}
          accent={d.totals.criticalOpen ? "rose" : "emerald"}
          hint={d.topCritical ? `First: ${d.topCritical.title}` : "No critical defects open"}
          href="/punch-list?severity=critical"
        />
        <StatCard
          label="Overdue repairs"
          value={d.totals.overdue}
          icon={Clock}
          accent={d.totals.overdue ? "amber" : "emerald"}
          hint={d.totals.overdue ? "Past their due date with a contractor" : "Every repair is on schedule"}
          href="/coordinator"
        />
        <StatCard
          label="Need your decision"
          value={d.totals.needsReview}
          icon={ClipboardList}
          accent="violet"
          hint={d.totals.needsReview ? "Low confidence or safety-critical: a person decides" : "Nothing waiting on you"}
          href="/punch-list?status=requires_human_review"
        />
        <StatCard
          label="Verified repairs"
          value={d.totals.verified}
          icon={CircleCheck}
          accent="emerald"
          progress={d.repairProgress}
          hint={
            d.repairProgress === null
              ? "No actionable defects yet"
              : `${percent(d.repairProgress)} of actionable defects`
          }
          href="/punch-list?status=visually_verified"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Defect trend" description={`Last 14 days · ${found14} found, ${resolved14} resolved`} />
          <CardBody>
            <TrendChart data={d.trend} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Outstanding by severity" action={<CardLink href="/punch-list">View all</CardLink>} />
          <CardBody className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
            <DonutChart
              centerLabel="open defects"
              segments={(["critical", "major", "minor"] as const).map((s) => ({
                label: s[0]!.toUpperCase() + s.slice(1),
                value: d.bySeverity[s],
                color: SEVERITY_COLORS[s],
              }))}
            />
            <ul className="w-full space-y-2.5">
              {(["critical", "major", "minor"] as const).map((s) => (
                <li key={s}>
                  <Link
                    href={`/punch-list?severity=${s}`}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.04]"
                  >
                    <span className="flex items-center gap-2 text-slate-300">
                      <span className="size-2.5 rounded-sm" style={{ background: SEVERITY_COLORS[s] }} aria-hidden />
                      {s[0]!.toUpperCase() + s.slice(1)}
                    </span>
                    <span className="font-semibold text-white tabular-nums">{d.bySeverity[s]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Repair pipeline"
          description="Where every repair task sits right now"
          action={<CardLink href="/coordinator">Coordinator</CardLink>}
        />
        <CardBody>
          <SegmentBar
            segments={(
              [
                "awaiting_review",
                "requires_human_review",
                "assigned",
                "in_progress",
                "unresolved",
                "repair_submitted",
                "verification_pending",
                "visually_verified",
              ] as const
            ).map((st) => ({
              label: DEFECT_STATUS_LABEL[st],
              value: st === "awaiting_review" ? d.byStatus.awaiting_review + d.byStatus.detected : d.byStatus[st],
              color: STATUS_COLOR[st],
            }))}
          />
        </CardBody>
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Projects"
            description="Open risk and progress by project"
            action={<CardLink href="/projects">Project records</CardLink>}
          />
          {d.projects.length === 0 ? (
            <EmptyState title="No projects yet" />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-[11px] tracking-wide text-slate-400 uppercase">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-5 py-2.5 font-medium">
                      Project
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Inspections
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Open
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Critical
                    </th>
                    <th scope="col" className="w-40 px-5 py-2.5 font-medium">
                      Progress
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.projects.map((p) => {
                    const pct = p.total ? p.verified / p.total : 0;
                    return (
                      <tr key={p.id} className="transition-colors hover:bg-white/[0.03]">
                        <td className="px-5 py-3">
                          <Link href={`/projects/${p.id}`} className="font-medium text-white hover:text-volt-200">
                            {p.name}
                          </Link>
                          <p className="text-xs text-slate-400">
                            {p.address} · last walk {formatDate(p.lastInspection)}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-slate-300 tabular-nums">{p.inspections}</td>
                        <td className="px-3 py-3 text-slate-300 tabular-nums">{p.open}</td>
                        <td
                          className={
                            p.critical
                              ? "px-3 py-3 font-semibold text-rose-300 tabular-nums"
                              : "px-3 py-3 text-slate-400 tabular-nums"
                          }
                        >
                          {p.critical}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <MiniBar value={p.verified} max={p.total} tone="emerald" className="flex-1" />
                            <span className="w-9 text-right text-xs text-slate-300 tabular-nums">
                              {p.total ? percent(pct) : "—"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Contractor workload" action={<CardLink href="/contractors">Manage</CardLink>} />
          <CardBody className="space-y-4">
            {d.contractorLoad.length === 0 && <p className="text-sm text-slate-400">No contractors yet.</p>}
            {d.contractorLoad.map((c) => (
              <div key={c.id}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-slate-100">{c.company}</span>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                    {c.open} open{c.overdue ? <span className="text-rose-300"> · {c.overdue} overdue</span> : null}
                  </span>
                </div>
                <MiniBar value={c.open} max={maxLoad} tone={c.overdue ? "rose" : "volt"} className="mt-1.5" />
                <p className="mt-1 text-[11px] text-slate-500">{c.trade}</p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent inspections" action={<CardLink href="/inspections">All inspections</CardLink>} />
          <ul className="divide-y divide-line">
            {d.recentInspections.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/inspections/${i.id}`}
                  className="group flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{i.title}</p>
                    <p className="text-xs text-slate-400">
                      {formatDate(i.createdAt)} · {i.location || "No location"}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <InspectionStatusBadge status={i.status} />
                    <ArrowUpRight
                      className="size-4 text-slate-500 transition-colors group-hover:text-volt-300"
                      aria-hidden
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Recent activity" action={<CardLink href="/audit">Inspection journal</CardLink>} />
          <CardBody>
            <ActivityFeed events={d.recentAudit} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
