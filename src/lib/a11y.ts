import type { KeyboardEvent } from "react";

/**
 * Keyboard support for `role="tablist"` (WAI-ARIA tabs pattern): Left/Right (and Up/Down) move to
 * the previous or next enabled tab, Home/End to the first or last, and the focused tab is selected.
 * Pair with `tabIndex={selected ? 0 : -1}` on each tab so Tab enters the list once.
 */
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>): void {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
  if (tabs.length === 0) return;
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
  const last = tabs.length - 1;
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? last
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? current <= 0
            ? last
            : current - 1
          : current >= last
            ? 0
            : current + 1;
  e.preventDefault();
  tabs[next]!.focus();
  tabs[next]!.click();
}
