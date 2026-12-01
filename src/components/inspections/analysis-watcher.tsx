"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Stepper } from "@/components/ui/stepper";
import { api } from "@/lib/api-client";

/** Polls an inspection that is analyzing and refreshes the page when it finishes. */
export function AnalysisWatcher({ inspectionId }: { inspectionId: string }) {
  const router = useRouter();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = setInterval(() => setElapsed((s) => s + 1), 1000);
    const poll = setInterval(async () => {
      try {
        const r = await api<{ inspection: { status: string } }>(`/api/inspections/${inspectionId}`);
        if (r.inspection.status !== "analyzing") router.refresh();
      } catch {
        // Keep polling.
      }
    }, 3000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [inspectionId, router]);

  const step = elapsed < 5 ? 1 : elapsed < 15 ? 2 : 3;
  return (
    <div aria-live="polite">
      <Stepper
        current={step}
        steps={[
          { label: "Upload walkthrough", detail: "Done" },
          { label: "Phantom scans every frame", detail: `${elapsed}s elapsed` },
          { label: "Detect and rate defects" },
          { label: "Build the punch list" },
        ]}
      />
    </div>
  );
}
