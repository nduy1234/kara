import type { PhantomMood } from "@/lib/phantom";
import { cn } from "@/lib/utils";

/**
 * Phantom, the ghost inspector: a friendly ghost in an electric-blue hard hat.
 * Pure SVG so it renders on the server. Decorative unless `label` is given.
 */
export function Ghost({
  mood = "idle",
  className,
  label,
  animate = true,
}: {
  mood?: PhantomMood;
  className?: string;
  label?: string;
  animate?: boolean;
}) {
  const eyeFill = mood === "scanning" ? "#7cc6ff" : "#0b1222";
  return (
    <span className={cn("relative inline-block shrink-0", className)}>
      {(mood === "scanning" || mood === "alert") && (
        <span
          className={cn(
            "absolute inset-[12%] rounded-full animate-pulse-ring",
            mood === "alert" ? "bg-rose-400/30" : "bg-volt-400/30",
          )}
          aria-hidden
        />
      )}
      <svg
        viewBox="0 0 64 64"
        className={cn("relative size-full drop-shadow-[0_6px_18px_rgb(22_143_255/0.45)]", animate && "animate-float")}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        {/* shadow */}
        <ellipse cx="32" cy="61" rx="14" ry="2" fill="#168fff" opacity="0.25" />
        {/* body */}
        <path
          d="M12 31C12 19.95 20.95 11 32 11s20 8.95 20 20v23q-5-5-10 0t-10 0q-5-5-10 0t-10 0Z"
          fill="#eef6ff"
          stroke="#b8e0ff"
          strokeWidth="1"
        />
        {/* side shading */}
        <path d="M44 16c5 3.5 8 9 8 15v23q-2.5-2.5-5-1.6V31c0-6-1.2-11-3-15Z" fill="#c9e3ff" opacity="0.7" />
        {/* hard hat */}
        <path d="M18 21c0-7.7 6.3-14 14-14s14 6.3 14 14Z" fill="#168fff" />
        <path d="M30 7.2h4V21h-4Z" fill="#3eabff" />
        <rect x="13" y="19.5" width="38" height="4.5" rx="2.25" fill="#0b72e0" />
        <path
          d="M22 13.5c1.5-2.4 3.6-4 6-4.8"
          stroke="#b8e0ff"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
          opacity="0.8"
        />
        {/* eyes */}
        {mood === "happy" ? (
          <g stroke="#0b1222" strokeWidth="2.4" strokeLinecap="round" fill="none">
            <path d="M22 33.5q3-4 6 0" />
            <path d="M36 33.5q3-4 6 0" />
          </g>
        ) : (
          <g
            className={animate ? "animate-blink" : undefined}
            style={{ transformBox: "fill-box", transformOrigin: "center" }}
          >
            <ellipse cx="25" cy="33" rx="3.2" ry="4.2" fill={eyeFill} />
            <ellipse cx="39" cy="33" rx="3.2" ry="4.2" fill={eyeFill} />
            <circle cx="26.2" cy="31.4" r="1.1" fill="#fff" opacity="0.9" />
            <circle cx="40.2" cy="31.4" r="1.1" fill="#fff" opacity="0.9" />
          </g>
        )}
        {mood === "concerned" && (
          <g stroke="#0b1222" strokeWidth="1.8" strokeLinecap="round">
            <path d="M21.5 27.5l6 1.6" />
            <path d="M42.5 27.5l-6 1.6" />
          </g>
        )}
        {/* mouth */}
        {mood === "alert" ? (
          <ellipse cx="32" cy="42" rx="2" ry="2.4" fill="#0b1222" />
        ) : mood === "concerned" ? (
          <path d="M28.5 43q3.5-2.6 7 0" stroke="#0b1222" strokeWidth="2" strokeLinecap="round" fill="none" />
        ) : (
          <path d="M28.5 40.5q3.5 3 7 0" stroke="#0b1222" strokeWidth="2" strokeLinecap="round" fill="none" />
        )}
        {/* cheeks */}
        <circle cx="20.5" cy="39" r="2" fill="#7cc6ff" opacity="0.35" />
        <circle cx="43.5" cy="39" r="2" fill="#7cc6ff" opacity="0.35" />
      </svg>
    </span>
  );
}
