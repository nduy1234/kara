import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { VerifyForm } from "@/components/defects/verify-form";
import { SeverityBadge, VerdictBadge, Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { effectiveVerdict } from "@/lib/domain/types";
import { listDefects } from "@/lib/services/defects";
import { listRecentVerifications } from "@/lib/services/verifications";
import { formatDateTime, formatTimestamp, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Repair Verification" };

export default async function VerificationPage() {
  const [queue, recentWithDefect] = await Promise.all([
    listDefects({ status: "ready_for_verification", includeLowConfidence: true }),
    listRecentVerifications(10),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="AI Repair Verification"
        title="Verify completed repairs"
        description="Upload a short follow-up clip of each repaired area. The AI compares it to the original finding and decides whether the fix is complete."
      />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Ready for verification" description={`${queue.length} item${queue.length === 1 ? "" : "s"} reported fixed by contractors`} />
          {queue.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="Nothing to verify" description="Items appear here when a contractor reports a repair complete." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {queue.map((d) => (
                <li key={d.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <Link href={`/defects/${d.id}`} className="text-sm font-medium text-slate-900 hover:text-brand-700">{d.title}</Link>
                      <p className="text-xs text-slate-500">
                        {d.location || "No location"} · {d.contractor?.company ?? "Unassigned"} · original evidence at {formatTimestamp(d.timestampSec)}
                      </p>
                    </div>
                    <SeverityBadge severity={d.severity} />
                  </div>
                  <VerifyForm defectId={d.id} compact />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Recent verdicts" />
          {recentWithDefect.length === 0 ? (
            <CardBody><p className="text-sm text-slate-500">No verifications yet.</p></CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentWithDefect.map(({ v, d }) => (
                <li key={v.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <VerdictBadge verdict={effectiveVerdict(v)} />
                    {v.override && <Badge tone="violet">Overridden</Badge>}
                    <span className="text-xs text-slate-500">{percent(v.confidence)} · {formatDateTime(v.createdAt)}</span>
                  </div>
                  {d && <Link href={`/defects/${d.id}`} className="mt-1 block text-sm font-medium text-slate-900 hover:text-brand-700">{d.title}</Link>}
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{v.reasoning}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
