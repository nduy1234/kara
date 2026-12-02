"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  body?: string;
}

const ToastContext = createContext<((t: Omit<ToastItem, "id">) => void) | null>(null);

export function useToast() {
  const push = useContext(ToastContext);
  if (!push) throw new Error("useToast must be used inside <ToastProvider>");
  return push;
}

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info } as const;
const TONES = {
  success: "border-emerald-400/30 text-emerald-300",
  error: "border-rose-400/30 text-rose-300",
  info: "border-volt-400/30 text-volt-300",
} as const;

function ToastCard({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  useEffect(() => {
    const t = setTimeout(() => onClose(item.id), item.kind === "error" ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [item.id, item.kind, onClose]);
  const Icon = ICONS[item.kind];
  return (
    <li
      className={cn(
        "pointer-events-auto flex w-full animate-fade-up items-start gap-3 rounded-xl border bg-ink-800/95 p-3.5 shadow-2xl shadow-black/50 backdrop-blur",
        TONES[item.kind],
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-white">{item.title}</p>
        {item.body && <p className="mt-0.5 text-xs text-slate-300">{item.body}</p>}
      </div>
      <button
        type="button"
        onClick={() => onClose(item.id)}
        className="rounded p-0.5 text-slate-400 hover:text-white"
        aria-label="Dismiss notification"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const push = useCallback((t: Omit<ToastItem, "id">) => {
    const id = next.current++;
    setItems((prev) => [...prev.slice(-3), { ...t, id }]);
  }, []);
  const remove = useCallback((id: number) => setItems((prev) => prev.filter((x) => x.id !== id)), []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <ol
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:top-5 sm:w-96"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onClose={remove} />
        ))}
      </ol>
    </ToastContext.Provider>
  );
}
