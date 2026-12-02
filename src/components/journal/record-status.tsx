import { CircleCheck, CircleDashed, CircleDot } from "lucide-react";
import type { RecordStatus } from "@/lib/domain/journal";
import { cn } from "@/lib/utils";

/** Final inspection status, shown the same way everywhere [audit-journal-history 5]. */
export function RecordStatusBadge({ status, large = false }: { status: RecordStatus; large?: boolean }) {
  const tone =
    status.state === "closed"
      ? "bg-emerald-400/10 text-emerald-200 ring-emerald-400/30"
      : status.state === "open"
        ? "bg-amber-400/10 text-amber-200 ring-amber-400/30"
        : "bg-slate-400/10 text-slate-300 ring-slate-400/20";
  const Icon = status.state === "closed" ? CircleCheck : status.state === "open" ? CircleDot : CircleDashed;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full ring-1 ring-inset",
        tone,
        large ? "px-3 py-1 text-sm font-semibold" : "px-2 py-0.5 text-[11px] font-medium",
      )}
    >
      <Icon className={large ? "size-4" : "size-3"} aria-hidden />
      {status.label}
    </span>
  );
}
