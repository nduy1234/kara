"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { PhantomDock } from "@/components/phantom/phantom-dock";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { NAV_SECTIONS, type NavCountKey } from "./nav-items";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

type Counts = Record<NavCountKey, number>;

function NavLinks({ pathname, counts }: { pathname: string; counts: Counts }) {
  return (
    <nav aria-label="Main" className="space-y-6">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title}>
          <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.16em] text-slate-500 uppercase">
            {section.title}
          </p>
          <ul className="space-y-0.5">
            {section.items.map(({ href, label, icon: Icon, count, step }) => {
              const active = isActive(pathname, href);
              const n = count ? counts[count] : 0;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-volt-500/10 text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-white",
                    )}
                  >
                    {active && (
                      <span
                        className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-volt-400 shadow-[0_0_12px_2px_rgb(62_171_255/0.6)]"
                        aria-hidden
                      />
                    )}
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        active ? "text-volt-300" : "text-slate-500 group-hover:text-slate-300",
                      )}
                      aria-hidden
                    />
                    <span className="flex-1">
                      {step && (
                        <span className="mr-1.5 font-mono text-[10px] text-slate-500" aria-hidden>
                          {step}
                        </span>
                      )}
                      {label}
                    </span>
                    {n > 0 && (
                      <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 tabular-nums">
                        {n}
                        <span className="sr-only">
                          {" "}
                          {count === "openDefects" ? "open" : count === "coordinator" ? "need attention" : "awaiting"}
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function EngineStatus({ label, live, hostedDemo }: { label: string; live: boolean; hostedDemo: boolean }) {
  return (
    <Link
      href="/settings"
      className="block rounded-xl border border-line bg-ink-850/80 px-3 py-2.5 text-xs transition-colors hover:border-volt-500/40"
    >
      <p className="flex items-center gap-2 font-medium text-white">
        <span
          className={cn(
            "size-2 rounded-full",
            live ? "bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153/0.8)]" : "bg-amber-400",
          )}
          aria-hidden
        />
        AI engine
      </p>
      <p className="mt-0.5 truncate text-slate-400">{label}</p>
      {hostedDemo && <p className="mt-1 text-slate-400">Public demo: data resets when the server restarts.</p>}
    </Link>
  );
}

export function AppShell({
  children,
  providerLabel,
  providerLive,
  counts,
  hostedDemo = false,
}: {
  children: ReactNode;
  providerLabel: string;
  providerLive: boolean;
  counts: Counts;
  hostedDemo?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  // Close the mobile menu after navigation (state adjusted during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-[70] rounded-lg bg-volt-600 px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-8 border-r border-line bg-ink-900/90 px-3 py-5 backdrop-blur lg:flex">
        <Link href="/" className="px-2">
          <Logo />
          <span className="sr-only">, go to the dashboard</span>
        </Link>
        <div className="flex-1 overflow-y-auto">
          <NavLinks pathname={pathname} counts={counts} />
        </div>
        <EngineStatus label={providerLabel} live={providerLive} hostedDemo={hostedDemo} />
      </aside>

      {/* Mobile and tablet top bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-ink-900/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/">
          <Logo />
          <span className="sr-only">, go to the dashboard</span>
        </Link>
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-200 hover:bg-white/5"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </header>
      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-30 bg-black/50 lg:hidden"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div
            id="mobile-nav"
            className="fixed inset-x-0 top-[61px] z-40 max-h-[calc(100dvh-61px)] animate-fade-up space-y-5 overflow-y-auto border-b border-line bg-ink-900 px-3 pt-4 pb-6 shadow-2xl lg:hidden"
          >
            <NavLinks pathname={pathname} counts={counts} />
            <EngineStatus label={providerLabel} live={providerLive} hostedDemo={hostedDemo} />
          </div>
        </>
      )}

      <main id="main" tabIndex={-1} className="outline-none lg:pl-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</div>
      </main>

      <PhantomDock />
    </div>
  );
}
