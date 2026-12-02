// Injected into every page while the demo is recorded (Playwright addInitScript).
// Draws element spotlights and a dark veil with chapter titles for scene transitions. The cursor is
// drawn later by the editor at 30 fps, so it stays smooth even when the page renders fewer frames.
// Nothing here changes the app: everything lives in one fixed, pointer-events:none layer that is
// appended after the app has hydrated.
(() => {
  if (window.__demo) return;
  const Z = 2147483000;
  let layer, veilEl;
  const css = `
#__demo_layer{position:fixed;inset:0;pointer-events:none;z-index:${Z};contain:strict}
#__demo_layer .spot{position:absolute;border-radius:14px;border:3px solid #3eabff;box-shadow:0 0 0 6px rgba(62,171,255,.16),0 0 28px 4px rgba(62,171,255,.45);opacity:0;transition:opacity .25s ease}
#__demo_layer .spot.on{opacity:1;animation:__demo_pulse 1.6s ease-in-out infinite}
@keyframes __demo_pulse{50%{box-shadow:0 0 0 10px rgba(62,171,255,.08),0 0 40px 8px rgba(62,171,255,.35)}}
#__demo_layer .veil{position:absolute;inset:0;background:#05080f;opacity:0;display:grid;place-items:center;transition-property:opacity;transition-timing-function:ease}
#__demo_layer .veil .t{text-align:center;color:#fff;opacity:0;transform:translateY(14px);transition:opacity .45s ease .1s,transform .6s cubic-bezier(.2,.8,.2,1) .1s}
#__demo_layer .veil.titled .t{opacity:1;transform:none}
#__demo_layer .veil .e{font:600 22px/1.2 var(--font-inter,Inter),system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#7cc6ff}
#__demo_layer .veil .h{margin-top:18px;font:600 76px/1.05 var(--font-display,"Space Grotesk"),system-ui,sans-serif;letter-spacing:-.025em}
#__demo_layer .veil .bar{margin:28px auto 0;width:120px;height:4px;border-radius:2px;background:linear-gradient(90deg,#168fff,#7cc6ff)}
`;
  function mount() {
    if (layer || !document.body) return;
    layer = document.createElement("div");
    layer.id = "__demo_layer";
    layer.setAttribute("aria-hidden", "true");
    const style = document.createElement("style");
    style.textContent = css;
    layer.append(style);
    veilEl = document.createElement("div");
    veilEl.className = "veil";
    veilEl.innerHTML = '<div class="t"><div class="e"></div><div class="h"></div><div class="bar"></div></div>';
    layer.append(veilEl);
    document.body.append(layer);
  }
  const spots = new Set();
  function track() {
    for (const s of spots) {
      const r = s.el.getBoundingClientRect();
      const p = s.pad;
      Object.assign(s.div.style, {
        left: `${r.left - p}px`,
        top: `${r.top - p}px`,
        width: `${r.width + 2 * p}px`,
        height: `${r.height + 2 * p}px`,
      });
    }
    if (spots.size) requestAnimationFrame(track);
  }

  window.__demo = {
    mount,
    /** Outline an element for `ms` milliseconds; follows it if the page scrolls. */
    spot(el, ms = 2200, pad = 8) {
      mount();
      if (!el || !layer) return;
      const div = document.createElement("div");
      div.className = "spot";
      layer.append(div);
      const s = { el, div, pad };
      spots.add(s);
      if (spots.size === 1) requestAnimationFrame(track);
      requestAnimationFrame(() => div.classList.add("on"));
      setTimeout(() => {
        div.classList.remove("on");
        setTimeout(() => {
          spots.delete(s);
          div.remove();
        }, 300);
      }, ms);
    },
    /** Fade a dark veil in or out, optionally with a chapter title. */
    veil({ on = true, ms = 400, title = "", eyebrow = "" } = {}) {
      mount();
      if (!veilEl) return;
      veilEl.style.transitionDuration = `${ms}ms`;
      veilEl.querySelector(".t").style.transition = ms === 0 ? "none" : "";
      veilEl.querySelector(".e").textContent = eyebrow;
      veilEl.querySelector(".h").textContent = title;
      veilEl.classList.toggle("titled", on && !!title);
      veilEl.querySelector(".bar").style.display = title ? "" : "none";
      veilEl.style.opacity = on ? "1" : "0";
    },
  };
  const later = () => setTimeout(mount, 60);
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
})();
