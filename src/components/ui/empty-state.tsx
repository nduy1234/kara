import type { ReactNode } from "react";
import { Ghost } from "@/components/phantom/ghost";
import type { PhantomMood } from "@/lib/phantom";

export function EmptyState({
  title,
  description,
  action,
  mood = "idle",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  mood?: PhantomMood;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <Ghost mood={mood} className="size-16" />
      <h3 className="mt-4 font-display text-base font-semibold text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
