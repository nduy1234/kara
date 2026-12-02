// Shared helpers for the title cards. The recorder calls these through page.evaluate, timed to the
// narration's word timestamps, so text appears as it is spoken.
window.studio = {
  $(id) {
    return document.getElementById(id);
  },
  setLogo(svg) {
    for (const el of document.querySelectorAll(".logo")) el.innerHTML = svg;
  },
  setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  },
  show(id, on = true) {
    document.getElementById(id)?.classList.toggle("show", on);
  },
  /** Run timed steps: [{ at: msFromNow, fn: "name", args: [...] }]. */
  run(steps) {
    for (const s of steps) setTimeout(() => window.studio[s.fn](...(s.args ?? [])), Math.max(0, s.at));
  },
};
