import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  body,
  bootApp,
  FAKE_KEY,
  frameUploads,
  params,
  request,
  seedTasks,
  uploadForm,
  videoFile,
  type App,
} from "./harness";

let app: App;

before(async () => {
  app = await bootApp({ fakeOpenAI: true });
});
after(() => app.shutdown());
beforeEach(() => app.reset());

const EVIL = { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" };

describe("error handling [security-privacy-testing 2]", () => {
  test("unexpected errors become a generic 500 without internals", async () => {
    const { route } = await import("@/lib/http");
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      const handler = route(async () => {
        throw new Error(`ENOENT: no such file or directory, open '${app.dataDir}/secret' ${FAKE_KEY}`);
      });
      const res = await body(await handler());
      assert.equal(res.status, 500);
      assert.deepEqual(res.error, { message: "Internal server error" });
      assert.equal(errors.length, 1, "logged once for the operator");
    } finally {
      console.error = original;
    }
  });

  test("validation errors are 400 with the failing fields", async () => {
    const settingsRoute = await import("@/app/api/settings/route");
    const res = await settingsRoute.PUT(
      request("/api/settings", {
        method: "PUT",
        json: {
          providerMode: "auto",
          model: "../../etc",
          openaiModel: "gpt",
          confidenceThreshold: 2,
          inspectionFocus: "",
          maxUploadMb: 0,
        },
      }),
    );
    assert.equal(res.status, 400);
    const json = (await res.json()) as { error: { message: string; issues: Array<{ path: string }> } };
    assert.equal(json.error.message, "Invalid input");
    const paths = json.error.issues.map((i) => i.path).sort();
    assert.deepEqual(paths, ["confidenceThreshold", "maxUploadMb", "model"]);
  });

  test("every JSON endpoint answers malformed JSON with 400 and a non-JSON body with 415", async () => {
    const { tasks } = await seedTasks(app, [{ title: "Crack" }]);
    const id = tasks[0]!.id;
    const endpoints: Array<[string, (req: never) => Promise<Response>]> = [
      ["/api/settings", (await import("@/app/api/settings/route")).PUT],
      ["/api/contractors", (await import("@/app/api/contractors/route")).POST],
      ["/api/coordinator/apply", (await import("@/app/api/coordinator/apply/route")).POST],
      [`/api/defects/${id}`, (r) => import("@/app/api/defects/[id]/route").then((m) => m.PATCH(r, params({ id })))],
      [
        `/api/defects/${id}/approve`,
        (r) => import("@/app/api/defects/[id]/approve/route").then((m) => m.POST(r, params({ id }))),
      ],
      [
        `/api/defects/${id}/notes`,
        (r) => import("@/app/api/defects/[id]/notes/route").then((m) => m.POST(r, params({ id }))),
      ],
    ];
    for (const [url, handler] of endpoints) {
      const malformed = await handler(
        request(url, { method: "POST", body: "{oops" }, { "Content-Type": "application/json" }) as never,
      );
      assert.equal(malformed.status, 400, `${url} malformed JSON`);
      const plain = await handler(
        request(url, { method: "POST", body: "{}" }, { "Content-Type": "text/plain" }) as never,
      );
      assert.equal(plain.status, 415, `${url} text/plain`);
    }
  });
});

describe("cross-site request protection [security-privacy-testing 2.6]", () => {
  test("every state-changing endpoint refuses a cross-site request and changes nothing", async () => {
    const { tasks, inspection } = await seedTasks(app, [{ title: "Crack", confidence: 0.3 }]);
    const id = tasks[0]!.id;
    const before = (await app.store.readDb()).audit.length;
    const json = { method: "POST", json: {} };
    const calls: Array<[string, () => Promise<Response>]> = [
      [
        "PUT settings",
        async () =>
          (await import("@/app/api/settings/route")).PUT(request("/api/settings", { ...json, method: "PUT" }, EVIL)),
      ],
      [
        "POST contractors",
        async () => (await import("@/app/api/contractors/route")).POST(request("/api/contractors", json, EVIL)),
      ],
      [
        "POST coordinator/apply",
        async () => (await import("@/app/api/coordinator/apply/route")).POST(request("/x", json, EVIL)),
      ],
      [
        "PATCH defect",
        async () =>
          (await import("@/app/api/defects/[id]/route")).PATCH(
            request("/x", { ...json, method: "PATCH" }, EVIL),
            params({ id }),
          ),
      ],
      [
        "POST approve",
        async () =>
          (await import("@/app/api/defects/[id]/approve/route")).POST(request("/x", json, EVIL), params({ id })),
      ],
      [
        "POST notes",
        async () =>
          (await import("@/app/api/defects/[id]/notes/route")).POST(request("/x", json, EVIL), params({ id })),
      ],
      [
        "POST verifications",
        async () =>
          (await import("@/app/api/defects/[id]/verifications/route")).POST(
            request("/x", { method: "POST", body: uploadForm({ source: "images" }, null, frameUploads(1)) }, EVIL),
            params({ id }),
          ),
      ],
      [
        "POST override",
        async () =>
          (await import("@/app/api/verifications/[id]/override/route")).POST(request("/x", json, EVIL), params({ id })),
      ],
      [
        "POST analyze",
        async () =>
          (await import("@/app/api/inspections/[id]/analyze/route")).POST(
            request("/x", { method: "POST" }, EVIL),
            params({ id: inspection.id }),
          ),
      ],
      [
        "POST report",
        async () =>
          (await import("@/app/api/inspections/[id]/report/route")).POST(
            request("/x", { method: "POST" }, EVIL),
            params({ id: inspection.id }),
          ),
      ],
      [
        "POST inspections",
        async () =>
          (await import("@/app/api/inspections/route")).POST(
            request("/x", { method: "POST", body: uploadForm({ title: "x" }, videoFile(), frameUploads(1)) }, EVIL),
          ),
      ],
    ];
    for (const [name, call] of calls) assert.equal((await call()).status, 403, name);
    assert.equal((await app.store.readDb()).audit.length, before, "nothing was journaled");
  });

  test("reads are not blocked, and same-origin and script requests are allowed", async () => {
    const settingsRoute = await import("@/app/api/settings/route");
    const get = settingsRoute.GET as unknown as (req: Request) => Promise<Response>;
    assert.equal((await get(request("/api/settings", {}, EVIL))).status, 200);
    const { tasks } = await seedTasks(app, [{ title: "Crack" }]);
    const notes = await import("@/app/api/defects/[id]/notes/route");
    const id = tasks[0]!.id;
    const same = await notes.POST(
      request(
        "/x",
        { method: "POST", json: { text: "Same origin" } },
        { Origin: "http://localhost:3000", "Sec-Fetch-Site": "same-origin" },
      ),
      params({ id }),
    );
    assert.equal(same.status, 201);
    const script = await notes.POST(request("/x", { method: "POST", json: { text: "From a script" } }), params({ id }));
    assert.equal(script.status, 201);
  });
});

describe("secrets [security-privacy-testing 1]", () => {
  test("settings and errors never contain the API key", async () => {
    const settingsRoute = await import("@/app/api/settings/route");
    const text = await (await settingsRoute.GET()).text();
    assert.ok(!text.includes(FAKE_KEY));
    assert.match(text, /"openai":true/);
    const dashboard = await import("@/app/api/dashboard/route");
    assert.ok(!(await (await dashboard.GET()).text()).includes(FAKE_KEY));
  });
});

describe("media access [security-privacy-testing 3]", () => {
  let mediaRoute: typeof import("@/app/api/media/[fileName]/route");
  const get = (fileName: string, headers: Record<string, string> = {}) =>
    mediaRoute.GET(request(`/api/media/${encodeURIComponent(fileName)}`, {}, headers), {
      params: Promise.resolve({ fileName }),
    });

  before(async () => {
    mediaRoute = await import("@/app/api/media/[fileName]/route");
  });

  test("only stored upload names are served; traversal and other files are 404", async () => {
    for (const name of [
      "../db.json",
      "..%2Fdb.json",
      "db.json",
      "/etc/passwd",
      "x.jpg",
      `${crypto.randomUUID()}.jpg`,
      `${crypto.randomUUID()}.exe`,
    ]) {
      assert.equal((await get(name)).status, 404, name);
    }
  });

  test("a stored frame is served with its type; videos support byte ranges", async () => {
    const projectId = (await app.store.readDb()).projects[0]!.id;
    const i = await app.inspections.createInspection({
      file: videoFile("video/webm", "a.webm", 1000),
      frames: frameUploads(1),
      title: "Media",
      projectId,
      location: "",
      inspector: "QA",
      durationSec: 30,
    });
    const frame = await get(i.frames[0]!.fileName);
    assert.equal(frame.status, 200);
    assert.equal(frame.headers.get("content-type"), "image/jpeg");

    const name = i.video!.fileName;
    const full = await get(name);
    assert.equal(full.headers.get("content-length"), "1000");
    assert.equal(full.headers.get("accept-ranges"), "bytes");
    const part = await get(name, { Range: "bytes=100-199" });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 100-199/1000");
    assert.equal((await part.arrayBuffer()).byteLength, 100);
    const suffix = await get(name, { Range: "bytes=-10" });
    assert.equal(suffix.headers.get("content-range"), "bytes 990-999/1000");
    const open = await get(name, { Range: "bytes=900-" });
    assert.equal(open.headers.get("content-range"), "bytes 900-999/1000");
    const beyond = await get(name, { Range: "bytes=5000-6000" });
    assert.equal(beyond.status, 416);
    assert.equal(beyond.headers.get("content-range"), "bytes */1000");
  });
});
