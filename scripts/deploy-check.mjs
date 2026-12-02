// Check a running PhantomInspect instance (local, Docker, or hosted) without changing user data.
//
//   BASE_URL=https://your-app.onrender.com node scripts/deploy-check.mjs
//   BASE_URL=http://localhost:3000 node scripts/deploy-check.mjs --upload-mb=45   (test instances only)
//
// Waits for the server (hosted free tiers can take a minute to wake up), then checks that every page
// returns 200, the security headers are present, Settings expose no keys, and the guided demo
// answers. --upload-mb=N also uploads a placeholder N MB video, which creates one inspection.
const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const uploadMb = Number(process.argv.find((a) => a.startsWith("--upload-mb="))?.split("=")[1] ?? 0);
const failures = [];
const rows = [];

function check(ok, label, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures.push(label);
}

async function timed(path, init) {
  const started = Date.now();
  const res = await fetch(BASE + path, { redirect: "manual", ...init });
  return { res, ms: Date.now() - started };
}

// 1. Wait for the server.
const deadline = Date.now() + 240_000;
let ready = null;
while (Date.now() < deadline) {
  try {
    const r = await timed("/api/projects");
    if (r.res.ok) {
      ready = r;
      break;
    }
  } catch {
    // not up yet
  }
  await new Promise((r) => setTimeout(r, 3000));
}
check(Boolean(ready), `server answers at ${BASE}`, ready ? `${ready.ms} ms` : "no answer within 240 s");
if (!ready) process.exit(1);

// 2. Pages.
const projects = (await ready.res.json()).data;
const demo = await (await fetch(`${BASE}/api/demo`)).json();
check(
  demo.data?.projectName === "PhantomInspect Construction Demo: Project Riverside",
  "guided demo project is available",
  `step ${demo.data?.step}/7`,
);
const pages = ["/", "/demo", "/projects", `/projects/${projects[0]?.id}`, "/inspections", "/defects", "/punch-list"];
pages.push("/coordinator", "/verification", "/contractors", "/audit", "/settings");
for (const path of pages) {
  const { res, ms } = await timed(path);
  const html = await res.text();
  rows.push([path, res.status, ms]);
  check(res.status === 200 && html.includes("<h1"), `page ${path}`, `${res.status}, ${ms} ms`);
}

// 3. Security headers and secrets.
const home = await fetch(`${BASE}/`);
const csp = home.headers.get("content-security-policy") ?? "";
check(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"), "Content-Security-Policy");
check(home.headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
check(!home.headers.get("x-powered-by"), "no X-Powered-By header");
const settingsText = await (await fetch(`${BASE}/api/settings`)).text();
const settings = JSON.parse(settingsText).data;
check(!/(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})/.test(settingsText), "Settings expose no API keys");
console.log(
  `      provider: ${settings.provider.active} (${settings.provider.isRealAI ? "real AI" : "Demo mode"}), upload limit ${settings.settings.maxUploadMb} MB`,
);

// 4. Optional large upload (creates one inspection).
if (uploadMb > 0) {
  const video = new Uint8Array(uploadMb * 1024 * 1024).fill(7);
  video.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]); // ftyp box
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(256).fill(9), 0xff, 0xd9]);
  const form = new FormData();
  form.set("title", `Deploy check ${uploadMb} MB upload`);
  form.set("projectId", projects[0].id);
  form.set("durationSec", "60");
  form.set("video", new Blob([video], { type: "video/mp4" }), "deploy-check.mp4");
  form.append("frame:1000", new Blob([jpeg], { type: "image/jpeg" }), "f.jpg");
  const { res, ms } = await timed("/api/inspections", { method: "POST", body: form });
  const body = await res.json().catch(() => ({}));
  check(res.status === 201, `${uploadMb} MB video upload`, `${res.status}, ${ms} ms`);
  if (res.status === 201) {
    const media = await fetch(`${BASE}/api/media/${body.data.video.fileName}`, { headers: { Range: "bytes=0-99" } });
    check(media.status === 206, "uploaded video streams with Range requests", String(media.status));
    check((await fetch(`${BASE}/api/projects`)).ok, "server still healthy after the upload");
  }
}

const times = rows.map((r) => r[2]).sort((a, b) => a - b);
console.log(`\nPage times: median ${times[Math.floor(times.length / 2)]} ms, slowest ${times.at(-1)} ms`);
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join("; ")}`);
  process.exit(1);
}
console.log("All deploy checks passed");
