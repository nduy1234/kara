import { Scale } from "lucide-react";
import { DISCLAIMER } from "@/lib/domain/verification";
import { cn } from "@/lib/utils";

/** Required next to every verification result [repair-verification 8]. */
export function VerificationDisclaimer({ className }: { className?: string }) {
  return (
    <p
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-xl border border-line bg-ink-900/60 px-3 py-2.5 text-xs leading-5 text-slate-400",
        className,
      )}
    >
      <Scale className="mt-0.5 size-3.5 shrink-0 text-slate-300" aria-hidden />
      {DISCLAIMER}
    </p>
  );
}
