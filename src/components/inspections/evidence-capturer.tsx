"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { captureFrame, loadVideo, seekTo } from "@/lib/api-client";

/**
 * Captures a still frame at each defect timestamp that has no evidence image yet,
 * then uploads them in one batch [defect-detection-evidence 4.6]. Fails silently if the
 * browser cannot decode the video; the timestamp link still works.
 */
export function EvidenceCapturer({
  inspectionId,
  src,
  targets,
}: {
  inspectionId: string;
  src: string;
  targets: Array<{ id: string; timestampSec: number }>;
}) {
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<"idle" | "capturing" | "done">("idle");
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (started.current || targets.length === 0) return;
    started.current = true;
    setState("capturing");
    (async () => {
      try {
        const v = await loadVideo(src);
        const form = new FormData();
        let n = 0;
        for (const t of targets) {
          try {
            await seekTo(v, t.timestampSec);
            const blob = await captureFrame(v);
            if (blob) {
              form.append(t.id, blob, `${t.id}.jpg`);
              n++;
              setCount(n);
            }
          } catch {
            // Skip frames that cannot be captured.
          }
        }
        if (n > 0) {
          await fetch(`/api/inspections/${inspectionId}/evidence`, { method: "POST", body: form });
          router.refresh();
        }
      } catch {
        // Video not decodable in this browser.
      } finally {
        setState("done");
      }
    })();
  }, [inspectionId, src, targets, router]);

  if (state !== "capturing") return null;
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-volt-500/10 px-3 py-1 text-xs text-volt-200 ring-1 ring-volt-400/30" role="status">
      <Camera className="size-3.5 animate-pulse" aria-hidden />
      Capturing evidence frames… {count}/{targets.length}
    </p>
  );
}
