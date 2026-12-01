import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { PhantomMessage } from "@/lib/phantom";
import { cn } from "@/lib/utils";
import { Ghost } from "./ghost";

/** Phantom speaking in context: ghost, headline, explanation, and next-step links. */
export function PhantomCallout({
  message,
  className,
  compact = false,
  children,
}: {
  message: PhantomMessage;
  className?: string;
  compact?: boolean;
  children?: ReactNode;
}) {
  const tone =
    message.mood === "alert"
      ? "border-rose-400/25 from-rose-500/10"
      : message.mood === "happy"
        ? "border-emerald-400/25 from-emerald-400/10"
        : message.mood === "concerned"
          ? "border-amber-400/25 from-amber-400/10"
          : "border-volt-400/25 from-volt-500/10";
  return (
    <aside
      aria-label="Phantom assistant"
      className={cn(
        "relative flex min-w-0 animate-fade-up gap-4 overflow-hidden rounded-2xl border bg-gradient-to-br to-transparent",
        compact ? "p-4" : "p-5",
        tone,
        className,
      )}
    >
      <Ghost mood={message.mood} className={compact ? "size-11" : "size-14"} />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-volt-300 uppercase">Phantom</p>
        <p className={cn("mt-1 font-display font-semibold text-white", compact ? "text-sm" : "text-base sm:text-lg")}>
          {message.title}
        </p>
        <p className="mt-1 text-sm leading-6 text-slate-300">{message.body}</p>
        {message.steps.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {message.steps.map((s) => (
              <li key={s.href + s.label}>
                <Link
                  href={s.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-ink-900/70 px-3 py-1 text-xs font-medium text-slate-100 transition-colors hover:border-volt-400/50 hover:text-white"
                >
                  {s.label}
                  <ArrowRight className="size-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {children}
      </div>
    </aside>
  );
}
