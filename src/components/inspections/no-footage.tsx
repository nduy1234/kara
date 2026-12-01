import { Ghost } from "@/components/phantom/ghost";

export function NoFootage({
  label = "Sample inspection: no video attached.",
  hint = "Upload a walkthrough to see real video evidence.",
}: {
  label?: string;
  hint?: string | null;
}) {
  return (
    <div className="relative grid grid-cols-1 aspect-video w-full place-items-center overflow-hidden bg-[radial-gradient(circle_at_center,rgb(22_143_255/0.12),transparent_60%)] px-6 text-center">
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(rgb(148 163 184/0.08) 1px,transparent 1px),linear-gradient(90deg,rgb(148 163 184/0.08) 1px,transparent 1px)",
          backgroundSize: "24px 24px",
        }}
        aria-hidden
      />
      <div className="relative">
        <Ghost mood="concerned" className="mx-auto size-14" />
        <p className="mt-3 text-sm text-slate-300">{label}</p>
        {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}
