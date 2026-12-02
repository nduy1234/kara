import Link from "next/link";
import { AlarmClock, ArrowUpRight, ClipboardCheck, Gavel, ShieldCheck } from "lucide-react";
import { ApplySuggestions } from "@/components/coordinator/apply-suggestions";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { ReminderDraft } from "@/components/tasks/reminder-draft";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { PRIORITY_LABEL } from "@/lib/domain/coordinator";
import { countWord } from "@/lib/phantom";
import { getCoordinatorPlan } from "@/lib/services/coordinator";
import { listDefects } from "@/lib/services/defects";
import { cn, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Repair Coordinator" };

const KIND_TONE: Record<string, string> = {
  follow_up: "text-rose-300",
  decide: "text-orange-300",
  send_back: "text-rose-300",
  verify: "text-cyan-300",
  approve_assign: "text-indigo-300",
  review: "text-indigo-300",
  wait: "text-slate-400",
  none: "text-slate-500",
};

export default async function CoordinatorPage() {
  const [plan, tasks] = await Promise.all([getCoordinatorPlan(), listDefects()]);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const top = plan.queue[0];
  const { counts } = plan;

  const assignRows = plan.awaitingApproval
    .filter((i) => i.suggestedContractor)
    .map((i) => {
      const t = byId.get(i.defectId);
      return {
        id: i.defectId,
        title: i.title,
        detail: `${i.suggestedContractor!.name} · ${PRIORITY_LABEL[i.priority]} · due ${formatDate(t?.dueDate ?? t?.suggestedDueDate)}`,
      };
    });
  const priorityRows = plan.priorityChanges.map((i) => ({
    id: i.defectId,
    title: i.title,
    detail: `${PRIORITY_LABEL[i.priority]} → ${PRIORITY_LABEL[i.recommendedPriority.priority]} (${i.recommendedPriority.reasons.join(", ")})`,
  }));

  return (
    <>
      <PageHeader
        eyebrow="Autonomous repair coordination"
        title="Repair coordinator"
        description="Phantom ranks every open repair task, flags overdue work, and recommends the next action. It never assigns, sends, or commits anything without your approval."
      />

      <PhantomCallout
        className="mb-6"
        message={{
          mood: counts.overdue ? "alert" : counts.open ? "idle" : "happy",
          title: !counts.open
            ? "Nothing left to coordinate."
            : counts.overdue
              ? `${countWord(counts.overdue, "repair")} overdue. Start there.`
              : `${countWord(counts.open, "open task")}. Here is the order I would tackle them in.`,
          body: top
            ? `Top of the list: ${top.action.label.charAt(0).toLowerCase()}${top.action.label.slice(1)} for "${top.title}". ${top.action.reason}`
            : "Upload a walkthrough to generate repair tasks.",
          steps: top
            ? [{ label: "Open top task", href: top.action.href }]
            : [{ label: "Start an inspection", href: "/inspections" }],
        }}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting approval"
          value={counts.awaitingApproval}
          icon={ClipboardCheck}
          accent="violet"
          hint="AI-generated tasks"
          href="/punch-list?status=awaiting_review"
        />
        <StatCard
          label="Needs a decision"
          value={counts.needsDecision}
          icon={Gavel}
          accent="amber"
          hint="Requires human review"
          href="/punch-list?status=requires_human_review"
        />
        <StatCard
          label="Overdue"
          value={counts.overdue}
          icon={AlarmClock}
          accent="rose"
          hint="Past due date"
          href="/punch-list?sort=due"
        />
        <StatCard
          label="Ready to verify"
          value={counts.toVerify}
          icon={ShieldCheck}
          accent="emerald"
          hint="Repair submitted"
          href="/verification"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader title="Next actions" description="Every open task, most urgent first" />
          {plan.queue.length === 0 ? (
            <EmptyState mood="happy" title="All repairs are verified or dismissed." />
          ) : (
            <ol className="divide-y divide-line">
              {plan.queue.map((i, n) => (
                <li key={i.defectId}>
                  <Link
                    href={i.action.href}
                    className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                  >
                    <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-xs text-slate-500">{n + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm font-medium", KIND_TONE[i.action.kind])}>
                        {i.action.label}
                      </span>
                      <span className="block truncate text-sm text-white">{i.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <StatusBadge status={i.status} />
                        <PriorityBadge priority={i.priority} />
                        {i.action.reason}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="mt-1 size-4 shrink-0 text-slate-500 group-hover:text-volt-300"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <div className="space-y-6 xl:col-span-5">
          <Card>
            <CardHeader
              title="Suggested assignments"
              description="Approve AI-generated tasks for the suggested contractor and due date"
            />
            <ApplySuggestions
              kind="assign"
              rows={assignRows}
              confirmLabel="Approve and assign selected"
              emptyText="No tasks are waiting for a suggested assignment."
            />
          </Card>
          <Card>
            <CardHeader
              title="Priority recommendations"
              description="Where my recommended priority differs from the current one"
            />
            <ApplySuggestions
              kind="priority"
              rows={priorityRows}
              confirmLabel="Apply selected priorities"
              emptyText="Every task is at its recommended priority."
            />
          </Card>
          <Card>
            <CardHeader
              title="Overdue repairs"
              description="Draft a follow-up to send yourself. Nothing is sent automatically."
            />
            {plan.overdue.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-400">Nothing is overdue.</p>
            ) : (
              <ul className="divide-y divide-line">
                {plan.overdue.map((i) => (
                  <li key={i.defectId} className="space-y-2 px-5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/defects/${i.defectId}`}
                          className="text-sm font-medium text-white hover:text-volt-200"
                        >
                          {i.title}
                        </Link>
                        <p className="text-xs text-rose-300">
                          {i.overdueDays} day{i.overdueDays === 1 ? "" : "s"} overdue ·{" "}
                          {i.contractorName ?? "Unassigned"}
                        </p>
                      </div>
                      <PriorityBadge priority={i.priority} />
                    </div>
                    {i.contractorName && <ReminderDraft taskId={i.defectId} label="Draft overdue follow-up" />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
