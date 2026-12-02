import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { bootApp, type App } from "./harness";

let app: App;

before(async () => {
  app = await bootApp();
});
after(() => app.shutdown());
beforeEach(() => app.reset());

const dbFile = () => path.join(app.dataDir, "db.json");

describe("JSON store [architecture-and-data 2.4, 2.5]", () => {
  test("concurrent mutations run one at a time and all of them persist", async () => {
    await app.store.readDb();
    const notes = Array.from({ length: 20 }, (_, i) => `note ${i}`);
    const [task] = (await app.store.readDb()).defects;
    await Promise.all(notes.map((text) => app.defects.addTaskNote(task!.id, text)));
    const saved = JSON.parse(readFileSync(dbFile(), "utf8")) as {
      defects: Array<{ id: string; notes: Array<{ text: string }> }>;
    };
    const texts = saved.defects.find((d) => d.id === task!.id)!.notes.map((n) => n.text);
    for (const t of notes) assert.ok(texts.includes(t), `${t} was lost`);
    assert.equal((await app.journal.journalIntegrity()).ok, true, "every event was chained in order");
  });

  test("a mutation that throws leaves db.json and memory unchanged, and later mutations still run", async () => {
    await app.store.readDb();
    const before = readFileSync(dbFile(), "utf8");
    await assert.rejects(
      app.store.mutateDb((db) => {
        db.projects.push({ id: crypto.randomUUID(), name: "Half-done", address: "", createdAt: "" });
        throw new Error("boom");
      }),
      /boom/,
    );
    assert.equal(readFileSync(dbFile(), "utf8"), before);
    assert.ok(!(await app.store.readDb()).projects.some((p) => p.name === "Half-done"));
    const [task] = (await app.store.readDb()).defects;
    await app.defects.addTaskNote(task!.id, "after the failure");
    assert.ok(readFileSync(dbFile(), "utf8").includes("after the failure"));
  });

  test("writes are atomic: no temporary files are left behind", async () => {
    const [task] = (await app.store.readDb()).defects;
    await Promise.all([1, 2, 3].map((n) => app.defects.addTaskNote(task!.id, `n${n}`)));
    const { readdirSync } = await import("node:fs");
    assert.deepEqual(
      readdirSync(app.dataDir).filter((f) => f.endsWith(".tmp")),
      [],
    );
  });
});
