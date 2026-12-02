"use client";

import { useEffect, useRef, useState } from "react";
import { Columns2, Flame, SquareSplitHorizontal } from "lucide-react";
import type { ObservationKind, VerificationObservation } from "@/lib/domain/types";
import { evidencePath, isSampleImage } from "@/lib/media";
import { cn, formatTimestamp } from "@/lib/utils";
import { onTabListKeyDown } from "@/lib/a11y";

type Mode = "side" | "slider" | "changes";

const KIND_STYLE: Record<ObservationKind, { label: string; tone: string }> = {
  resolved: { label: "Resolved", tone: "bg-emerald-400/15 text-emerald-200 ring-emerald-400/40" },
  remaining_damage: { label: "Remaining damage", tone: "bg-rose-500/15 text-rose-200 ring-rose-400/40" },
  new_issue: { label: "New issue", tone: "bg-amber-400/15 text-amber-200 ring-amber-400/40" },
  unclear: { label: "Unclear", tone: "bg-slate-400/15 text-slate-200 ring-slate-400/30" },
};

const W = 320;
const H = 180;

/** Draw an image letterboxed into a W×H canvas and return grayscale values. */
function luma(img: HTMLImageElement, ctx: CanvasRenderingContext2D): Float32Array {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const s = Math.min(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  const px = ctx.getImageData(0, 0, W, H).data;
  const out = new Float32Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4]! * 0.299 + px[i * 4 + 1]! * 0.587 + px[i * 4 + 2]! * 0.114;
  return out;
}

/** 3×3 box blur to suppress noise and small misalignment before differencing. */
function blur(a: Float32Array): Float32Array {
  const out = new Float32Array(a.length);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) {
            sum += a[yy * W + xx]!;
            n++;
          }
        }
      out[y * W + x] = sum / n;
    }
  return out;
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("load failed"));
    img.src = src;
  });
}

/**
 * Original and follow-up evidence side by side, as a wipe slider, or with a change heatmap
 * [repair-verification 7]. The heatmap is a pixel difference: helpful for spotting change,
 * not proof of repair.
 */
export function ComparisonViewer({
  before,
  after,
  bestAfterIndex = 0,
  observations = [],
  beforeLabel,
  afterLabel,
}: {
  before: { fileName: string; timestampSec: number } | null;
  after: Array<{ fileName: string; timestampSec: number }>;
  bestAfterIndex?: number;
  observations?: VerificationObservation[];
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const [mode, setMode] = useState<Mode>("side");
  const [index, setIndex] = useState(Math.min(bestAfterIndex, Math.max(0, after.length - 1)));
  const [split, setSplit] = useState(50);
  // Heatmap results are keyed by the image pair, so switching images never shows a stale result.
  const [heatResult, setHeatResult] = useState<{ key: string; url: string; changed: number } | null>(null);
  const [heatErrorKey, setHeatErrorKey] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const current = after[index];
  const beforeSrc = before ? evidencePath(before.fileName) : null;
  const afterSrc = current ? evidencePath(current.fileName) : null;

  // Re-select the provider's clearest image when a different result is shown (state adjusted
  // during render instead of in an effect).
  const selectionKey = `${bestAfterIndex}:${after.length}`;
  const [lastSelectionKey, setLastSelectionKey] = useState(selectionKey);
  if (selectionKey !== lastSelectionKey) {
    setLastSelectionKey(selectionKey);
    setIndex(Math.min(bestAfterIndex, Math.max(0, after.length - 1)));
  }

  const heatKey = mode === "changes" && beforeSrc && afterSrc ? `${beforeSrc}|${afterSrc}` : null;
  const heat = heatResult && heatResult.key === heatKey ? heatResult : null;
  const heatError = heatKey !== null && heatErrorKey === heatKey;

  // Compute the change heatmap when the Changes view is open.
  useEffect(() => {
    if (!heatKey || !beforeSrc || !afterSrc) return;
    let cancelled = false;
    (async () => {
      try {
        const [a, b] = await Promise.all([load(beforeSrc), load(afterSrc)]);
        const c = (canvas.current ??= document.createElement("canvas"));
        c.width = W;
        c.height = H;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        const la = blur(luma(a, ctx));
        const lb = blur(luma(b, ctx));
        // Normalize brightness so an exposure change alone does not light up the whole frame.
        const mean = (x: Float32Array) => x.reduce((s, v) => s + v, 0) / x.length;
        const shift = mean(la) - mean(lb);
        const out = ctx.createImageData(W, H);
        let changed = 0;
        for (let i = 0; i < la.length; i++) {
          const d = Math.abs(la[i]! - (lb[i]! + shift));
          const t = Math.min(1, Math.max(0, (d - 18) / 60));
          if (t > 0.15) changed++;
          out.data[i * 4] = 255;
          out.data[i * 4 + 1] = Math.round(200 * (1 - t));
          out.data[i * 4 + 2] = 40;
          out.data[i * 4 + 3] = Math.round(t * 190);
        }
        ctx.putImageData(out, 0, 0);
        if (!cancelled) setHeatResult({ key: heatKey, url: c.toDataURL("image/png"), changed: changed / la.length });
      } catch {
        if (!cancelled) setHeatErrorKey(heatKey);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [heatKey, beforeSrc, afterSrc]);

  const tabs: Array<{ key: Mode; label: string; icon: typeof Columns2 }> = [
    { key: "side", label: "Side by side", icon: Columns2 },
    { key: "slider", label: "Slider", icon: SquareSplitHorizontal },
    { key: "changes", label: "Highlight changes", icon: Flame },
  ];
  const sample = isSampleImage(before?.fileName) || isSampleImage(current?.fileName);

  const pane = (label: string, tone: string, src: string | null, caption: string, overlay?: React.ReactNode) => (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-line bg-ink-900/60">
      <figcaption className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs">
        <span className={cn("font-semibold tracking-wide uppercase", tone)}>{label}</span>
        <span className="truncate text-slate-400">{caption}</span>
      </figcaption>
      <div className="relative aspect-video bg-black">
        {src ? (
          <img
            loading="lazy"
            decoding="async"
            src={src}
            alt={`${label} evidence`}
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center text-xs text-slate-400">Not available</p>
        )}
        {overlay}
      </div>
    </figure>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          onKeyDown={onTabListKeyDown}
          aria-label="Comparison view"
          className="flex flex-wrap gap-1.5"
        >
          {tabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              tabIndex={mode === key ? 0 : -1}
              onClick={() => setMode(key)}
              disabled={key !== "side" && (!beforeSrc || !afterSrc)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:opacity-40",
                mode === key ? "bg-volt-600 text-white" : "bg-white/[0.04] text-slate-300 hover:text-white",
              )}
            >
              <Icon className="size-3.5" aria-hidden /> {label}
            </button>
          ))}
        </div>
        {sample && (
          <span className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-inset ring-amber-400/30">
            Sample illustrations
          </span>
        )}
      </div>

      {mode === "side" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pane(
            "Original",
            "text-rose-300",
            beforeSrc,
            beforeLabel ?? (before ? `@ ${formatTimestamp(before.timestampSec)}` : "No original evidence"),
          )}
          {pane(
            "Follow-up",
            "text-emerald-300",
            afterSrc,
            afterLabel ?? (current ? `Image ${index + 1} of ${after.length}` : "No follow-up yet"),
          )}
        </div>
      )}

      {mode === "slider" && beforeSrc && afterSrc && (
        <div>
          <div className="relative aspect-video overflow-hidden rounded-xl border border-line bg-black select-none">
            <img
              loading="lazy"
              decoding="async"
              src={afterSrc}
              alt="Follow-up evidence"
              className="absolute inset-0 size-full object-contain"
            />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <img
                loading="lazy"
                decoding="async"
                src={beforeSrc}
                alt="Original evidence"
                className="absolute inset-0 size-full object-contain"
              />
            </div>
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgb(255_255_255/0.8)]"
              style={{ left: `${split}%` }}
              aria-hidden
            />
            <span className="absolute top-2 left-2 rounded bg-ink-950/85 px-2 py-0.5 text-[11px] font-semibold text-rose-300 uppercase">
              Original
            </span>
            <span className="absolute top-2 right-2 rounded bg-ink-950/85 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 uppercase">
              Follow-up
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            aria-label="Wipe between original and follow-up"
            className="mt-3 w-full accent-volt-500"
          />
        </div>
      )}

      {mode === "changes" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pane("Original", "text-rose-300", beforeSrc, before ? `@ ${formatTimestamp(before.timestampSec)}` : "")}
          {pane(
            "Changes",
            "text-amber-300",
            afterSrc,
            heat
              ? `${Math.round(heat.changed * 100)}% of the image changed`
              : heatError
                ? "Could not compute"
                : "Computing…",
            heat ? (
              <img
                loading="lazy"
                decoding="async"
                src={heat.url}
                alt=""
                className="absolute inset-0 size-full object-contain mix-blend-screen"
              />
            ) : null,
          )}
          <p className="text-xs text-slate-400 lg:col-span-2">
            Highlighted areas differ between the two images after brightness normalization. Camera movement also shows
            up as change, so use this to guide your eye, not as proof of repair.
          </p>
        </div>
      )}

      {after.length > 1 && (
        <div>
          <p className="mb-2 text-xs text-slate-400">
            Follow-up images · the AI marked image {Math.min(bestAfterIndex, after.length - 1) + 1} as the clearest view
          </p>
          <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {after.map((f, i) => (
              <li key={f.fileName}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-pressed={i === index}
                  aria-label={`Show follow-up image ${i + 1}`}
                  className={cn(
                    "relative block aspect-video w-full overflow-hidden rounded-md ring-1 transition",
                    i === index ? "ring-2 ring-volt-400" : "ring-line opacity-75 hover:opacity-100",
                  )}
                >
                  <img
                    loading="lazy"
                    decoding="async"
                    src={evidencePath(f.fileName)}
                    alt=""
                    className="size-full object-cover"
                  />
                  {observations.some((o) => o.afterFrameIndex === i && o.kind === "remaining_damage") && (
                    <span
                      className="absolute top-0.5 right-0.5 size-2 rounded-full bg-rose-400 ring-2 ring-ink-900"
                      aria-hidden
                    />
                  )}
                  <span className="absolute bottom-0.5 left-0.5 rounded bg-ink-950/85 px-1 font-mono text-[9px] text-white">
                    {i + 1}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {observations.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium tracking-wide text-slate-300">Visual evidence</p>
          <ul className="space-y-1.5">
            {observations.map((o, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setIndex(Math.min(o.afterFrameIndex, after.length - 1))}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-white/[0.04]",
                    o.afterFrameIndex === index && "bg-white/[0.04]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset",
                      KIND_STYLE[o.kind].tone,
                    )}
                  >
                    {KIND_STYLE[o.kind].label}
                  </span>
                  <span className="text-slate-200">{o.finding}</span>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-slate-500">
                    img {o.afterFrameIndex + 1}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
