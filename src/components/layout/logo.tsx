import { Ghost } from "@/components/phantom/ghost";

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <Ghost className="size-9" animate={false} />
      <div className="leading-tight">
        <p className="font-display text-[15px] font-semibold tracking-tight text-white">
          Phantom<span className="text-volt-400">Inspect</span>
        </p>
        <p className="text-[10px] font-medium tracking-[0.14em] text-slate-400 uppercase">Video → Verified repairs</p>
      </div>
    </div>
  );
}
