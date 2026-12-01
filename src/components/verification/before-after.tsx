import { NoFootage } from "@/components/inspections/no-footage";
import { VerdictBadge } from "@/components/ui/badge";
import type { Verdict } from "@/lib/domain/types";
import { formatDateTime, formatTimestamp } from "@/lib/utils";

/** Side-by-side original evidence and follow-up footage [repair-verification 6]. */
export function BeforeAfter({
  before,
  after,
}: {
  before: { src: string | null; timestampSec: number; poster: string | null; capturedAt: string };
  after: { src: string; capturedAt: string; verdict: Verdict } | null;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <figure className="overflow-hidden rounded-xl border border-line bg-ink-900/60">
        <figcaption className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs">
          <span className="font-semibold tracking-wide text-rose-300 uppercase">Before</span>
          <span className="truncate text-slate-400">
            {formatDateTime(before.capturedAt)} · @ {formatTimestamp(before.timestampSec)}
          </span>
        </figcaption>
        {before.src ? (
          <video
            src={`${before.src}#t=${before.timestampSec}`}
            poster={before.poster ?? undefined}
            controls
            playsInline
            preload="metadata"
            className="aspect-video w-full bg-black"
          />
        ) : (
          <NoFootage label="Original footage not attached." hint={null} />
        )}
      </figure>
      <figure className="overflow-hidden rounded-xl border border-line bg-ink-900/60">
        <figcaption className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs">
          <span className="font-semibold tracking-wide text-emerald-300 uppercase">After</span>
          {after ? (
            <span className="flex items-center gap-2 text-slate-400">
              {formatDateTime(after.capturedAt)} <VerdictBadge verdict={after.verdict} />
            </span>
          ) : (
            <span className="text-slate-400">Awaiting follow-up</span>
          )}
        </figcaption>
        {after ? (
          <video src={after.src} controls playsInline preload="metadata" className="aspect-video w-full bg-black" />
        ) : (
          <NoFootage label="No follow-up video yet." hint="Upload a 10–20 second clip of the repaired area." />
        )}
      </figure>
    </div>
  );
}
