export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-brand-400 to-brand-700 shadow-sm">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 3c-4 0-7 3-7 7v10l2.5-1.5L10 20l2-1.5 2 1.5 2.5-1.5L19 20V10c0-4-3-7-7-7Z" strokeLinejoin="round" />
          <path d="m9 11 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">PhantomInspect</p>
        <p className="text-[11px] text-brand-200">Video to verified repairs</p>
      </div>
    </div>
  );
}
