import { DemoRunner } from "@/components/demo/demo-runner";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PageHeader } from "@/components/ui/page-header";
import { getDemoState } from "@/lib/services/demo";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const state = await getDemoState();
  return (
    <>
      <PageHeader
        eyebrow="Guided demo · no setup needed"
        title={state.projectName}
        description="Walk through the whole workflow on a sample room with three visible defects: a wall crack, water damage, and exposed wiring. Each step uses the real app; only the AI answers are scripted."
      />
      <DemoNotice what="walkthroughs, findings, and verification results" sample className="mb-6" />
      <DemoRunner initial={state} />
    </>
  );
}
