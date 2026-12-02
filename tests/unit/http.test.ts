import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { z } from "zod";
import { assertSameOrigin, handleError, HttpError, jsonBody, routeId } from "@/lib/http";
import { assertDeclaredSize, checkVideo, hasVideoSignature, isCompleteJpeg } from "@/lib/files";

const req = (headers: Record<string, string>, method = "POST", body?: string) =>
  new Request("http://localhost:3000/api/x", { method, headers, body });

describe("API error responses [security-privacy-testing 2]", () => {
  test("HttpError keeps its status and message", async () => {
    const res = handleError(new HttpError(409, "Conflict here"));
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: { message: "Conflict here" } });
  });

  test("zod errors list each failing field", async () => {
    let err: unknown;
    try {
      z.object({ a: z.string(), b: z.number() }).parse({ a: 1 });
    } catch (e) {
      err = e;
    }
    const json = (await handleError(err).json()) as { error: { message: string; issues: Array<{ path: string }> } };
    assert.equal(json.error.message, "Invalid input");
    assert.deepEqual(
      json.error.issues.map((i) => i.path),
      ["a", "b"],
    );
  });

  test("route ids must be UUIDs", async () => {
    assert.equal(
      await routeId(Promise.resolve({ id: "6f1c7a8e-2b1d-4c3e-9f4a-1b2c3d4e5f60" })),
      "6f1c7a8e-2b1d-4c3e-9f4a-1b2c3d4e5f60",
    );
    await assert.rejects(routeId(Promise.resolve({ id: "../etc" })), z.ZodError);
  });
});

describe("JSON request bodies", () => {
  test("parses JSON, including +json media types", async () => {
    assert.deepEqual(await jsonBody(req({ "Content-Type": "application/json; charset=utf-8" }, "POST", '{"a":1}')), {
      a: 1,
    });
    assert.deepEqual(await jsonBody(req({ "Content-Type": "application/merge-patch+json" }, "POST", "[]")), []);
  });

  test("malformed or empty JSON is 400; other content types are 415", async () => {
    await assert.rejects(
      jsonBody(req({ "Content-Type": "application/json" }, "POST", "{x")),
      (e: HttpError) => e.status === 400,
    );
    await assert.rejects(
      jsonBody(req({ "Content-Type": "application/json" }, "POST", "")),
      (e: HttpError) => e.status === 400,
    );
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", ""]) {
      await assert.rejects(
        jsonBody(req(type ? { "Content-Type": type } : {}, "POST", "{}")),
        (e: HttpError) => e.status === 415,
        type,
      );
    }
  });
});

describe("same-origin check [security-privacy-testing 2.6]", () => {
  const allowed: Array<Record<string, string>> = [
    {},
    { Origin: "http://localhost:3000" },
    { "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:3000" },
    { "Sec-Fetch-Site": "none" },
    // A hosting proxy rewrote Host; the browser still says the request is same-origin.
    { "Sec-Fetch-Site": "same-origin", Origin: "https://phantominspect.example.com" },
  ];
  const refused: Array<Record<string, string>> = [
    { Origin: "https://evil.example" },
    { Origin: "http://localhost:3001" },
    { Origin: "null" },
    { Origin: "not a url" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ];
  for (const headers of allowed)
    test(`allows ${JSON.stringify(headers)}`, () => assert.doesNotThrow(() => assertSameOrigin(req(headers))));
  for (const headers of refused) {
    test(`refuses ${JSON.stringify(headers)}`, () =>
      assert.throws(
        () => assertSameOrigin(req(headers)),
        (e: HttpError) => e.status === 403,
      ));
  }
  test("safe methods are never blocked", () => {
    assert.doesNotThrow(() => assertSameOrigin(req({ Origin: "https://evil.example" }, "GET")));
  });
  test("a proxy's forwarded host is honored", () => {
    assert.doesNotThrow(() =>
      assertSameOrigin(req({ Origin: "https://inspect.example.com", "X-Forwarded-Host": "inspect.example.com" })),
    );
  });
});

describe("upload checks [video-inspection-workflow 1, 6]", () => {
  test("a complete JPEG has start and end markers", () => {
    assert.equal(isCompleteJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9])), true);
    assert.equal(
      isCompleteJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9, 0, 0])),
      true,
      "trailing padding",
    );
    assert.equal(isCompleteJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])), false, "truncated");
    assert.equal(isCompleteJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xd9])), false, "PNG");
    assert.equal(isCompleteJpeg(new Uint8Array([])), false);
  });

  const FTYP = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70];
  const EBML = [0x1a, 0x45, 0xdf, 0xa3];
  const file = (type: string, name: string, head: number[] = FTYP, size = 16) => {
    const bytes = new Uint8Array(size);
    if (size) bytes.set(head.slice(0, size));
    return new File([bytes], name, { type });
  };

  test("video type comes from the MIME type, else the extension", async () => {
    assert.equal(await checkVideo(file("video/mp4", "a"), 100), "mp4");
    assert.equal(await checkVideo(file("video/x-m4v", "a"), 100), "mp4");
    assert.equal(await checkVideo(file("", "IMG_1.MOV"), 100), "mov");
    assert.equal(await checkVideo(file("application/octet-stream", "a.m4v"), 100), "mp4");
    assert.equal(await checkVideo(file("video/webm", "a", EBML), 100), "webm");
    await assert.rejects(checkVideo(file("video/x-matroska", "a.mkv", EBML), 100), (e: HttpError) => e.status === 400);
    await assert.rejects(checkVideo(file("video/mp4", "a.mp4", FTYP, 0), 100), /empty/);
    await assert.rejects(
      checkVideo(file("video/mp4", "a.mp4", FTYP, 2 * 1024 * 1024), 1),
      (e: HttpError) => e.status === 413,
    );
  });

  test("the first bytes must match the claimed container [security-privacy-testing 2.5]", async () => {
    const text = [...new TextEncoder().encode("hello, this is a text file")];
    await assert.rejects(checkVideo(file("video/mp4", "notes.mp4", text), 100), /does not look like/);
    await assert.rejects(
      checkVideo(file("video/webm", "a.webm", FTYP), 100),
      /does not look like/,
      "MP4 bytes named WebM",
    );
    await assert.rejects(
      checkVideo(file("video/mp4", "a.mp4", EBML), 100),
      /does not look like/,
      "WebM bytes named MP4",
    );
    for (const box of ["ftyp", "moov", "mdat", "wide", "free"]) {
      const head = [0, 0, 0, 8, ...[...box].map((c) => c.charCodeAt(0))];
      assert.equal(hasVideoSignature(new Uint8Array(head), "mov"), true, box);
    }
    assert.equal(hasVideoSignature(new Uint8Array([0, 0, 0]), "mp4"), false, "too short");
  });

  test("the declared request size allows the video limit plus frames and overhead", () => {
    const limit = 100 * 1024 * 1024 + 24 * 1.5 * 1024 * 1024 + 1024 * 1024;
    assert.doesNotThrow(() => assertDeclaredSize(req({ "Content-Length": String(limit) }), 100, 24));
    assert.throws(
      () => assertDeclaredSize(req({ "Content-Length": String(limit + 1) }), 100, 24),
      (e: HttpError) => e.status === 413,
    );
    assert.doesNotThrow(() => assertDeclaredSize(req({}), 1, 24), "no declared length: checked later");
  });
});
