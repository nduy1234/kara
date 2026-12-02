import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  body,
  bootApp,
  fixtureFile,
  frameUploads,
  jpegFile,
  request,
  uploadForm,
  videoFile,
  type App,
} from "./harness";

let app: App;
let route: typeof import("@/app/api/inspections/route");
let projectId: string;

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

before(async () => {
  app = await bootApp();
  route = await import("@/app/api/inspections/route");
});
after(() => app.shutdown());
beforeEach(async () => {
  await app.reset();
  projectId = (await app.store.readDb()).projects[0]!.id;
});

const create = (file: File, frames = frameUploads(3), extra: Record<string, unknown> = {}) =>
  app.inspections.createInspection({
    file,
    frames,
    title: "Level 2 walkthrough",
    projectId,
    location: "Level 2",
    inspector: "QA",
    durationSec: 30,
    ...extra,
  });

async function rejects(promise: Promise<unknown>, status: number, message: RegExp) {
  await assert.rejects(promise, (err: { status?: number; message: string }) => {
    assert.equal(err.status, status, err.message);
    assert.match(err.message, message);
    return true;
  });
}

describe("video upload and validation [video-inspection-workflow 1]", () => {
  test("stores a real WebM walkthrough with its SHA-256 and journals the upload", async () => {
    const file = fixtureFile("walkthrough.webm", "video/webm");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const inspection = await create(file, frameUploads(4, 16), { durationSec: 16 });
    assert.equal(inspection.status, "uploaded");
    assert.equal(inspection.video?.mimeType, "video/webm");
    assert.equal(inspection.video?.sizeBytes, bytes.length);
    assert.equal(inspection.video?.sha256, sha256(bytes));
    assert.equal(inspection.frames.length, 4);
    assert.ok(inspection.frames.every((f) => /^[0-9a-f]{64}$/.test(f.sha256 ?? "")));
    assert.deepEqual(app.uploads(), [inspection.video!.fileName, ...inspection.frames.map((f) => f.fileName)].sort());
    const event = (await app.store.readDb()).audit.at(-1)!;
    assert.equal(event.action, "inspection.uploaded");
    assert.match(event.message, new RegExp(`SHA-256 ${inspection.video!.sha256!.slice(0, 12)}`));
  });

  test("accepts MP4, M4V, MOV, and WebM by type, and by extension when the type is generic", async () => {
    const cases: Array<[File, string, string]> = [
      [videoFile("video/mp4", "a.mp4"), "video/mp4", ".mp4"],
      [videoFile("video/x-m4v", "a.m4v"), "video/mp4", ".mp4"],
      [videoFile("video/quicktime", "a.mov"), "video/quicktime", ".mov"],
      [videoFile("video/webm", "a.webm"), "video/webm", ".webm"],
      [videoFile("application/octet-stream", "phone.MOV"), "video/quicktime", ".mov"],
      [videoFile("", "clip.m4v"), "video/mp4", ".mp4"],
    ];
    for (const [file, mime, ext] of cases) {
      const i = await create(file);
      assert.equal(i.video?.mimeType, mime, file.name);
      assert.ok(i.video?.fileName.endsWith(ext), file.name);
    }
  });

  test("sorts frames by time and keeps two-decimal timestamps", async () => {
    const frames = [
      { timestampSec: 20.456, file: jpegFile(1) },
      { timestampSec: 1.2, file: jpegFile(2) },
      { timestampSec: 9.999, file: jpegFile(3) },
    ];
    const i = await create(videoFile(), frames);
    assert.deepEqual(
      i.frames.map((f) => f.timestampSec),
      [1.2, 10, 20.46],
    );
  });
});

describe("upload edge cases store nothing [video-inspection-workflow 1.3–1.5, 1.13, 6.5]", () => {
  const cases: Array<[string, () => Promise<unknown>, number, RegExp]> = [
    ["a text file", () => create(videoFile("text/plain", "notes.txt")), 400, /Unsupported file type/],
    ["an image posing as a video", () => create(videoFile("image/png", "shot.png")), 400, /Unsupported file type/],
    ["an AVI video", () => create(videoFile("video/x-msvideo", "old.avi")), 400, /Unsupported file type/],
    ["an empty video", () => create(videoFile("video/mp4", "empty.mp4", 0)), 400, /empty/],
    [
      "a text file renamed to .mp4",
      () => create(new File(["just some site notes, not a video"], "walk.mp4", { type: "video/mp4" })),
      400,
      /does not look like an MP4, MOV, or WebM video/,
    ],
    ["no frames", () => create(videoFile(), []), 400, /Attach the frames/],
    ["more than 24 frames", () => create(videoFile(), frameUploads(25)), 400, /at most 24 frames/],
    [
      "a frame that is not a JPEG",
      () => create(videoFile(), [{ timestampSec: 1, file: new File([new Uint8Array(64).fill(1)], "x.jpg") }]),
      400,
      /must be JPEG/,
    ],
    [
      "a truncated JPEG frame (no end marker)",
      () =>
        create(videoFile(), [
          { timestampSec: 1, file: new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], "cut.jpg") },
        ]),
      400,
      /not a complete JPEG/,
    ],
    [
      "a frame over 1.5 MB",
      () => create(videoFile(), [{ timestampSec: 1, file: jpegFile(1, 1.6 * 1024 * 1024) }]),
      400,
      /under 1.5 MB/,
    ],
    [
      "a negative frame timestamp",
      () => create(videoFile(), [{ timestampSec: -1, file: jpegFile(1) }]),
      400,
      /non-negative/,
    ],
    [
      "a frame past the end of the video",
      () => create(videoFile(), [{ timestampSec: 45, file: jpegFile(1) }]),
      400,
      /past the end/,
    ],
    [
      "an unknown project",
      () => create(videoFile(), frameUploads(2), { projectId: crypto.randomUUID() }),
      400,
      /Unknown project/,
    ],
  ];
  for (const [name, run, status, message] of cases) {
    test(`rejects ${name}`, async () => {
      const before = app.uploads();
      await rejects(run(), status, message);
      assert.deepEqual(app.uploads(), before, "no files are left behind");
      assert.equal((await app.store.readDb()).inspections.filter((i) => !i.isSample).length, 0);
    });
  }

  test("rejects a video over the upload limit with 413", async () => {
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, maxUploadMb: 1 });
    await rejects(create(videoFile("video/mp4", "big.mp4", 1.5 * 1024 * 1024)), 413, /1 MB upload limit/);
    assert.deepEqual(app.uploads(), []);
  });
});

describe("POST /api/inspections", () => {
  const post = (form: FormData | string, headers: Record<string, string> = {}) =>
    route.POST(request("/api/inspections", { method: "POST", body: form }, headers));

  test("creates an inspection from a browser-style multipart upload", async () => {
    const res = await body<{ id: string; status: string }>(
      await post(uploadForm({ title: "Upload", projectId, durationSec: 30 }, videoFile(), frameUploads(2))),
    );
    assert.equal(res.status, 201);
    assert.equal(res.data.status, "uploaded");
  });

  test("a malformed multipart body is 400, not 500", async () => {
    const res = await body(
      await post("--x\r\nnot really multipart", { "Content-Type": "multipart/form-data; boundary=x" }),
    );
    assert.equal(res.status, 400);
    assert.match(res.error!.message, /incomplete or malformed/);
  });

  test("a missing video field, title, or project is 400 with details", async () => {
    const noVideo = await body(await post(uploadForm({ title: "T", projectId }, null, frameUploads(1))));
    assert.equal(noVideo.status, 400);
    assert.match(noVideo.error!.message, /Attach a video/);
    const noTitle = await post(uploadForm({ projectId }, videoFile(), frameUploads(1)));
    const issues = (await noTitle.json()) as { error: { issues: Array<{ path: string }> } };
    assert.equal(noTitle.status, 400);
    assert.ok(issues.error.issues.some((i) => i.path === "title"));
  });

  test("frame fields must be named frame:<milliseconds>", async () => {
    const form = uploadForm({ title: "T", projectId }, videoFile(), []);
    form.append("frame:abc", jpegFile(1), "x.jpg");
    const res = await body(await post(form));
    assert.equal(res.status, 400);
    assert.match(res.error!.message, /frame:<milliseconds>/);
  });

  test("an upload whose declared size exceeds the limit is refused before the body is read", async () => {
    const { settings } = await app.settings.getSettings();
    await app.settings.updateSettings({ ...settings, maxUploadMb: 1 });
    const res = await body(
      await post("x", {
        "Content-Length": String(200 * 1024 * 1024),
        "Content-Type": "multipart/form-data; boundary=x",
      }),
    );
    assert.equal(res.status, 413);
    assert.deepEqual(app.uploads(), []);
  });

  test("a cross-site upload is refused with 403 and stores nothing [security-privacy-testing 2.6]", async () => {
    const form = uploadForm({ title: "CSRF", projectId }, videoFile(), frameUploads(1));
    const crossSite: Array<Record<string, string>> = [
      { Origin: "https://evil.example" },
      { "Sec-Fetch-Site": "cross-site" },
      { Origin: "null" },
    ];
    for (const headers of crossSite) {
      const res = await body(await post(form, headers));
      assert.equal(res.status, 403, JSON.stringify(headers));
    }
    assert.deepEqual(app.uploads(), []);
    const same = await post(uploadForm({ title: "Same origin", projectId }, videoFile(), frameUploads(1)), {
      Origin: "http://localhost:3000",
      "Sec-Fetch-Site": "same-origin",
    });
    assert.equal(same.status, 201);
  });
});
