import { cn, formatDate } from "@/lib/utils";

/* All charts are server-rendered SVG with a visually hidden data table for screen readers. */

export function ProgressRing({
  value,
  size = 120,
  stroke = 10,
  label,
  sublabel,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  label: string;
  sublabel?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value));
  return (
    <div className="relative grid grid-cols-1 shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        role="img"
        aria-label={`${label}: ${value === null ? "no data" : `${Math.round(pct * 100)}%`}`}
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.06)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ring-grad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-1000"
        />
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7cc6ff" />
            <stop offset="100%" stopColor="#168fff" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute text-center">
        <p className="font-display text-2xl font-semibold text-white tabular-nums">
          {value === null ? "—" : `${Math.round(pct * 100)}%`}
        </p>
        {sublabel && <p className="text-[11px] text-slate-400">{sublabel}</p>}
      </div>
    </div>
  );
}

export interface Segment {
  label: string;
  value: number;
  color: string; // CSS color
}

export function SegmentBar({ segments, className }: { segments: Segment[]; className?: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div className={className}>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-white/5"
        role="img"
        aria-label={segments.map((s) => `${s.label} ${s.value}`).join(", ")}
      >
        {total > 0 &&
          segments.map((s) =>
            s.value > 0 ? (
              <div
                key={s.label}
                className="h-full transition-[width] duration-700 first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
                title={`${s.label}: ${s.value}`}
              />
            ) : null,
          )}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center justify-between gap-2 text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
            <span className="font-medium text-white tabular-nums">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DonutChart({
  segments,
  centerLabel,
  size = 148,
}: {
  segments: Segment[];
  centerLabel: string;
  size?: number;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = total > 1 ? 4 : 0;
  let offset = 0;
  return (
    <div className="relative grid grid-cols-1 shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.06)" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((s) => {
            if (s.value === 0) return null;
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                strokeDashoffset={-offset}
              >
                <title>{`${s.label}: ${s.value}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute text-center">
        <p className="font-display text-3xl font-semibold text-white tabular-nums">{total}</p>
        <p className="text-[11px] text-slate-400">{centerLabel}</p>
      </div>
      <div className="sr-only">
        <table>
          <caption>{centerLabel}</caption>
          <tbody>
            {segments.map((s) => (
              <tr key={s.label}>
                <th scope="row">{s.label}</th>
                <td>{s.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TrendChart({
  data,
  height = 160,
}: {
  data: Array<{ date: string; found: number; resolved: number }>;
  height?: number;
}) {
  const width = 560;
  const pad = { t: 12, r: 8, b: 22, l: 8 };
  const max = Math.max(2, ...data.map((d) => Math.max(d.found, d.resolved)));
  const x = (i: number) => pad.l + (i / Math.max(1, data.length - 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const line = (key: "found" | "resolved") =>
    data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
  const area = (key: "found" | "resolved") => `${line(key)} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  // Count back from today so the last label never collides with its neighbour.
  const ticks = data.filter((_, i) => (data.length - 1 - i) % 3 === 0);

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" aria-hidden preserveAspectRatio="none">
        <defs>
          <linearGradient id="found-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#168fff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#168fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="resolved-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={pad.l}
            x2={width - pad.r}
            y1={y(max * f)}
            y2={y(max * f)}
            stroke="rgb(148 163 184 / 0.08)"
            strokeDasharray="3 4"
          />
        ))}
        <path d={area("found")} fill="url(#found-fill)" />
        <path d={area("resolved")} fill="url(#resolved-fill)" />
        <path d={line("found")} fill="none" stroke="#3eabff" strokeWidth="2" strokeLinejoin="round" />
        <path d={line("resolved")} fill="none" stroke="#34d399" strokeWidth="2" strokeLinejoin="round" />
        {data.map((d, i) => (
          <g key={d.date}>
            <circle cx={x(i)} cy={y(d.found)} r={d.found ? 3 : 0} fill="#3eabff">
              <title>{`${formatDate(d.date)}: ${d.found} found, ${d.resolved} resolved`}</title>
            </circle>
            <circle cx={x(i)} cy={y(d.resolved)} r={d.resolved ? 3 : 0} fill="#34d399" />
          </g>
        ))}
        {ticks.map((d) => {
          const i = data.indexOf(d);
          return (
            <text
              key={d.date}
              x={x(i)}
              y={height - 6}
              textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
              fill="#94a3b8"
              fontSize="10"
            >
              {new Date(d.date + "T00:00:00Z").toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
            </text>
          );
        })}
      </svg>
      <div className="mt-2 flex gap-4 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-volt-400" aria-hidden />
          Found
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-emerald-400" aria-hidden />
          Resolved
        </span>
      </div>
      <div className="sr-only">
        <table>
          <caption>Defects found and resolved per day, last {data.length} days</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Found</th>
              <th scope="col">Resolved</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.date}>
                <td>{d.date}</td>
                <td>{d.found}</td>
                <td>{d.resolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MiniBar({
  value,
  max,
  tone = "volt",
  className,
}: {
  value: number;
  max: number;
  tone?: "volt" | "rose" | "amber" | "emerald";
  className?: string;
}) {
  const colors = { volt: "bg-volt-400", rose: "bg-rose-400", amber: "bg-amber-400", emerald: "bg-emerald-400" };
  return (
    <div className={cn("h-1.5 rounded-full bg-white/5", className)} aria-hidden>
      <div
        className={cn("h-1.5 rounded-full transition-[width] duration-700", colors[tone])}
        style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }}
      />
    </div>
  );
}
