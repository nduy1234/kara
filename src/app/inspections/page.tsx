import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { InspectionUploader } from "@/components/inspections/inspection-uploader";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { InspectionStatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listProjects } from "@/lib/services/contractors";
import { listInspections } from "@/lib/services/inspections";
import { getSettings } from "@/lib/services/settings";
import { formatBytes, formatDate, formatTimestamp } from "@/lib/utils";
import { PROVIDER_LABEL } from "@/lib/domain/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inspections" };

export default async function InspectionsPage() {
  const [inspections, projects, { settings, provider }] = await Promise.all([
    listInspections(),
    listProjects(),
    getSettings(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="AI video inspection"
        title="Inspection workspace"
        description="Upload a phone or body-cam walkthrough. Phantom finds visible defects and links each one to the moment it appears."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <PhantomCallout
            compact
            message={{
              mood: "idle",
              title: "Drop me a walkthrough. I will do the walking.",
              body: provider.isRealAI
                ? `I extract representative frames in your browser, then analyze them with ${PROVIDER_LABEL[provider.active]} (${provider.model}). Walk slowly and pause on problem areas.`
                : "No AI credentials are configured, so I am in Demo mode. Frame extraction and the workflow are real, but findings are simulated samples, not AI analysis.",
              steps: provider.isRealAI ? [] : [{ label: "Configure an AI provider", href: "/settings" }],
            }}
          />
          <Card glow>
            <CardHeader title="New inspection" description="Video, project, and location" />
            <CardBody>
              <InspectionUploader
                projects={projects}
                maxUploadMb={settings.maxUploadMb}
                isRealAI={provider.isRealAI}
                providerLabel={PROVIDER_LABEL[provider.active]}
              />
            </CardBody>
          </Card>
        </div>

        <Card className="xl:col-span-3">
          <CardHeader
            title="Inspection history"
            description={`${inspections.length} inspection${inspections.length === 1 ? "" : "s"}, newest first`}
          />
          {inspections.length === 0 ? (
            <EmptyState
              title="No inspections yet"
              description="Upload your first walkthrough video and Phantom will get to work."
            />
          ) : (
            <ul className="divide-y divide-line">
              {inspections.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/inspections/${i.id}`}
                    className="group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white group-hover:text-volt-100">{i.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {i.projectName} · {i.location || "No location"} · {formatDate(i.createdAt)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {i.video
                          ? `${formatBytes(i.video.sizeBytes)}${i.video.durationSec ? ` · ${formatTimestamp(i.video.durationSec)}` : ""}`
                          : "No footage"}
                        {i.frames.length ? ` · ${i.frames.length} frames` : ""}
                        {i.provider ? ` · ${i.provider === "demo" ? "Demo mode" : i.model}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xs text-slate-300 tabular-nums">
                        {i.defectCount} defect{i.defectCount === 1 ? "" : "s"}
                      </span>
                      <InspectionStatusBadge status={i.status} />
                      <ArrowUpRight className="size-4 text-slate-500 group-hover:text-volt-300" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
