import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
  glow = false,
}: {
  className?: string;
  children: ReactNode;
  glow?: boolean;
}) {
  return (
    <section
      className={cn(
        "relative min-w-0 rounded-2xl border border-line bg-ink-850/85 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.04),0_24px_48px_-32px_rgb(0_0_0/0.8)] backdrop-blur-sm",
        glow &&
          "border-volt-500/30 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_0_0_1px_rgb(22_143_255/0.08),0_24px_60px_-30px_rgb(22_143_255/0.45)]",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
  icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <span className="mt-0.5 text-volt-300">{icon}</span>}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-slate-400">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("px-5 py-4", className)}>{children}</div>;
}

export function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-xs font-medium text-volt-300 hover:text-volt-200">
      {children}
    </Link>
  );
}
