import Link from "next/link";
import { ScanSearch } from "lucide-react";
import { UploadForm } from "@/components/inspections/upload-form";
import { InspectionStatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listProjects } from "@/lib/services/contractors";
import { listInspections } from "@/lib/services/inspections";
import { getSettings } from "@/lib/services/settings";
import { formatDate, humanize } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Video Inspection" };

export default async function InspectionsPage() {
  const [inspections, projects, { settings, provider }] = await Promise.all([listInspections(), listProjects(), getSettings()]);

  return (
    <>
      <PageHeader
        eyebrow="AI Video Inspection"
        title="Inspect a site from a walkthrough video"
        description="Upload a phone or body-cam walkthrough. The AI locates visible defects and links each one to the moment it appears."
      />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader
            title="New inspection"
            description={provider.active === "gemini" ? `Analyzed by Gemini (${provider.model})` : "Analyzed by Demo AI. Add a Gemini key for real analysis."}
          />
          <CardBody>
            <UploadForm projects={projects} maxUploadMb={settings.maxUploadMb} />
          </CardBody>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader title="Inspection history" description={`${inspections.length} inspection${inspections.length === 1 ? "" : "s"}`} />
          {inspections.length === 0 ? (
            <EmptyState icon={ScanSearch} title="No inspections yet" description="Upload your first walkthrough video to get started." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {inspections.map((i) => (
                <li key={i.id}>
                  <Link href={`/inspections/${i.id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{i.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {i.projectName} · {i.location || "No location"} · {formatDate(i.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xs text-slate-500">{i.defectCount} defects</span>
                      {i.provider && <span className="text-xs text-slate-400">{humanize(i.provider)}</span>}
                      <InspectionStatusBadge status={i.status} />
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
