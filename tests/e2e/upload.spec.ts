import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, fixture, test, uploadWalkthrough } from "./fixtures";

type Inspection = { frames: Array<{ fileName: string; timestampSec: number }>; status: string; provider: string };
type Defect = { id: string; evidenceImage: string; timestampSec: number; status: string };

test.describe("video upload and frame extraction in the browser [video-inspection-workflow 1, 6]", () => {
  test("a WebM walkthrough is decoded locally, uploaded with its frames, and analyzed in Demo mode", async ({
    page,
    api,
  }) => {
    const id = await uploadWalkthrough(page);
    const { inspection, defects } = await api.get<{ inspection: Inspection; defects: Defect[] }>(
      `/api/inspections/${id}`,
    );
    expect(inspection.status).toBe("completed");
    expect(inspection.provider).toBe("demo");
    // 16 s clip at one candidate per 1.5 s.
    expect(inspection.frames.length).toBeGreaterThanOrEqual(8);
    expect(inspection.frames.length).toBeLessThanOrEqual(24);
    const times = inspection.frames.map((f) => f.timestampSec);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((t) => t >= 0 && t <= 16)).toBe(true);

    expect(defects.length).toBeGreaterThan(0);
    for (const d of defects) {
      const frame = inspection.frames.find((f) => f.fileName === d.evidenceImage);
      expect(frame, "each finding's evidence is one of the extracted frames").toBeTruthy();
      expect(d.timestampSec).toBe(frame!.timestampSec);
    }

    await expect(page.getByText("Demo mode · simulated").first()).toBeVisible();
    const evidence = page.locator(`img[src*="${defects[0]!.evidenceImage}"]`).first();
    await expect(evidence).toBeVisible();
    expect(await evidence.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  test("a clip shorter than 50 ms still yields a frame with a valid timestamp", async ({ page, api }) => {
    const id = await uploadWalkthrough(page, fixture("tiny.webm"), "Tiny clip");
    const { inspection } = await api.get<{ inspection: Inspection }>(`/api/inspections/${id}`);
    expect(inspection.frames.length).toBe(1);
    expect(inspection.frames[0]!.timestampSec).toBeGreaterThanOrEqual(0);
  });

  test("footage with no change between frames still yields frames across the clip", async ({ page, api }) => {
    const id = await uploadWalkthrough(page, fixture("static.webm"), "Static camera");
    const { inspection } = await api.get<{ inspection: Inspection }>(`/api/inspections/${id}`);
    expect(inspection.frames.length).toBeGreaterThanOrEqual(3);
    expect(inspection.frames.at(-1)!.timestampSec - inspection.frames[0]!.timestampSec).toBeGreaterThan(5);
  });
});

test.describe("upload edge cases are caught before anything is sent", () => {
  const invalid = [
    {
      name: "a text file",
      file: { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("site notes") },
      message: /not a supported video/,
    },
    {
      name: "an empty video",
      file: { name: "empty.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(0) },
      message: /empty/,
    },
    {
      name: "a file that is not really a video",
      file: {
        name: "broken.webm",
        mimeType: "video/webm",
        buffer: Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7) % 256)),
      },
      message: /cannot decode the video/,
    },
  ];
  for (const { name, file, message } of invalid) {
    test(`rejects ${name}`, async ({ page }) => {
      const uploads: string[] = [];
      page.on("request", (r) => r.method() === "POST" && uploads.push(r.url()));
      await page.goto("/inspections", { waitUntil: "networkidle" });
      await page.locator("#video").setInputFiles(file);
      await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible({ timeout: 30_000 });
      expect(uploads, "nothing is uploaded").toEqual([]);
    });
  }

  test("rejects audio without a picture track", async ({ page }) => {
    await page.goto("/inspections", { waitUntil: "networkidle" });
    await page.locator("#video").setInputFiles(fixture("audio-only.webm"));
    await expect(page.getByRole("alert").filter({ hasText: /no visible picture track|cannot decode/ })).toBeVisible({
      timeout: 30_000,
    });
  });

  test("rejects a video over the upload limit from Settings", async ({ page, api }) => {
    const before = await api.settings();
    await api.setSettings({ maxUploadMb: 1 });
    try {
      await page.goto("/inspections", { waitUntil: "networkidle" });
      const big = readFileSync(fixture("walkthrough.webm"));
      await page
        .locator("#video")
        .setInputFiles({ name: "long.webm", mimeType: "video/webm", buffer: Buffer.concat([big, big]) });
      await expect(page.getByRole("alert").filter({ hasText: /The limit is 1 MB/ })).toBeVisible();
    } finally {
      await api.setSettings({ maxUploadMb: before.maxUploadMb });
    }
  });
});

test.describe("API protection seen from a browser [security-privacy-testing 2.6]", () => {
  // The refused request is logged by the browser as a failed resource load.
  test.use({ allowedConsoleErrors: [/status of 403/] });
  test("another site cannot upload to the app through the visitor's browser", async ({ page, api, baseURL }) => {
    const before = (await api.get<unknown[]>("/api/inspections")).length;
    const [project] = await api.get<Array<{ id: string }>>("/api/projects");
    // The "attacker" page is served by a separate server on 127.0.0.1 (a different site from
    // localhost, and without the app's CSP), so the request below is a real cross-site post that
    // reaches the app.
    const other = createServer((_req, res) => res.end("<!doctype html><title>Other site</title>"));
    await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
    await page.goto(`http://127.0.0.1:${(other.address() as AddressInfo).port}/`);
    // A complete, valid upload: without the same-origin check it would create an inspection.
    const status = await page.evaluate(
      async ({ url, projectId }) => {
        const form = new FormData();
        form.set("title", "Cross-site");
        form.set("projectId", projectId);
        form.set("durationSec", "10");
        const video = new Uint8Array(64).fill(7);
        video.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]); // ftyp box: passes the server's signature check
        form.set("video", new Blob([video], { type: "video/mp4" }), "x.mp4");
        const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(3), 0xff, 0xd9]);
        form.append("frame:1000", new Blob([jpeg], { type: "image/jpeg" }), "f.jpg");
        const res = await fetch(`${url}/api/inspections`, { method: "POST", body: form, mode: "no-cors" });
        return res.type;
      },
      { url: baseURL!, projectId: project!.id },
    );
    other.close();
    expect(status).toBe("opaque");
    expect((await api.get<unknown[]>("/api/inspections")).length).toBe(before);
  });
});
