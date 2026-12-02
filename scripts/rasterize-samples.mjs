// Render each sample SVG in public/samples to a JPEG twin (used in PDF reports, which cannot embed SVG).
// Usage: node scripts/rasterize-samples.mjs   (requires the `playwright` package and Chromium)
import { readdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const dir = "public/samples";
const files = (await readdir(dir)).filter((f) => f.endsWith(".svg"));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
for (const f of files) {
  const svg = (await readFile(`${dir}/${f}`, "utf8")).replace(/width="640" height="360"/, 'width="960" height="540"');
  await page.setContent(`<html><body style="margin:0;background:#fff">${svg}</body></html>`);
  await page.screenshot({
    path: `${dir}/${f.replace(/\.svg$/, ".jpg")}`,
    type: "jpeg",
    quality: 85,
    clip: { x: 0, y: 0, width: 960, height: 540 },
  });
}
await browser.close();
console.log(`rasterized ${files.length} sample illustrations`);
