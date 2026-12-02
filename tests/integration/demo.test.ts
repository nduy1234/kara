import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { body, bootApp, request, type App } from "./harness";

let app: App;
let demo: typeof import("@/lib/services/demo");

before(async () => {
  app = await bootApp(); // no keys: the demo must not need credentials
  demo = await import("@/lib/services/demo");
});
after(() => app.shutdown());
beforeEach(() => app.reset());

describe("Project Riverside guided demo [demo-experience]", () => {
  test("the project is preloaded and starts at step 0", async () => {
    const s = await demo.getDemoState();
    assert.equal(s.projectName, "PhantomInspect Construction Demo: Project Riverside");
    assert.equal(s.step, 0);
    assert.equal(s.steps.length, 7);
    assert.ok((await app.store.readDb()).projects.some((p) => p.id === demo.DEMO_PROJECT_ID));
  });

  test("each step does one thing, and the run ends with 2 of 3 visually verified", async () => {
    let s = await demo.nextDemoStep();
    assert.equal(s.step, 1);
    assert.match(s.inspection!.title, /\(sample\)$/);
    assert.equal(s.inspection!.frames.length, 3);

    s = await demo.nextDemoStep();
    assert.equal(s.step, 2);
    assert.deepEqual(
      s.tasks.map((t) => [t.category, t.status]),
      [
        ["wall_crack", "detected"],
        ["water_damage", "detected"],
        ["exposed_wiring", "detected"],
      ],
    );
    for (const t of s.tasks) {
      assert.match(t.evidenceImage, /^samples\/.+\.svg$/);
      assert.ok(t.description && t.confidence > 0 && t.timestampSec > 0);
    }

    s = await demo.nextDemoStep();
    assert.equal(s.step, 3);
    assert.ok(s.tasks.every((t) => t.status === "awaiting_review" && t.suggestedTrade));

    s = await demo.nextDemoStep();
    assert.equal(s.step, 4);
    assert.ok(s.tasks.every((t) => t.status === "repair_submitted" && t.contractor));

    s = await demo.nextDemoStep();
    assert.equal(s.step, 5);
    assert.equal(s.followUp!.length, 3);

    s = await demo.nextDemoStep();
    assert.equal(s.step, 6);
    assert.deepEqual(
      s.tasks.map((t) => [t.title, t.verification!.outcome, t.status]),
      [
        ["Diagonal crack above window", "visually_verified", "visually_verified"],
        ["Water stain on ceiling", "visually_verified", "visually_verified"],
        ["Exposed wiring at open junction box", "unresolved", "unresolved"],
      ],
    );

    s = await demo.nextDemoStep();
    assert.equal(s.step, 7);
    assert.equal(s.final!.message, "2 of 3 defects visually verified. One issue still requires attention.");
    await assert.rejects(demo.nextDemoStep(), (e: { status?: number }) => e.status === 409);
  });

  test("results are labeled simulated and the journal stays intact", async () => {
    await demo.runDemoToEnd();
    const db = await app.store.readDb();
    const vs = db.verifications.filter(
      (v) => db.defects.find((d) => d.id === v.defectId)?.projectId === demo.DEMO_PROJECT_ID,
    );
    assert.equal(vs.length, 3);
    for (const v of vs) {
      assert.equal(v.provider, "demo");
      assert.match(v.reasoning, /^Demo mode \(simulated, not AI analysis\):/);
      assert.equal(v.sourceType, "sample");
    }
    const completed = db.audit.filter(
      (e) => e.action === "verification.completed" && e.projectId === demo.DEMO_PROJECT_ID,
    );
    assert.ok(completed.every((e) => /Simulated comparison \(Demo mode\)/.test(e.message)));
    assert.ok(db.audit.some((e) => e.action === "demo.result_reported" && /2 of 3/.test(e.message)));
    const out = execFileSync(process.execPath, ["scripts/verify-journal.mjs", path.join(app.dataDir, "db.json")], {
      encoding: "utf8",
    });
    assert.match(out, /^OK/);
  });

  test("reset restores the starting point, keeps history, and the demo runs again", async () => {
    const first = await demo.runDemoToEnd();
    const r = await demo.resetDemo();
    assert.equal(r.step, 0);
    assert.equal(r.tasks.length, 0);
    const db = await app.store.readDb();
    assert.ok(db.defects.filter((d) => first.tasks.some((t) => t.id === d.id)).every((d) => d.supersededAt));
    assert.ok(
      !(await app.inspections.listInspections()).some((i) => i.id === first.inspection!.id),
      "archived run is hidden",
    );
    assert.equal((await app.journal.journalIntegrity()).ok, true);

    const second = await demo.runDemoToEnd();
    assert.equal(second.final!.verified, 2);
    assert.equal(second.runs, 2);
    assert.notEqual(second.inspection!.id, first.inspection!.id);
    const record = await app.projects.getProjectRecord(demo.DEMO_PROJECT_ID);
    assert.equal(record!.inspections.length, 1, "the project record shows only the current run");
    const dashboard = await (await import("@/lib/services/dashboard")).getDashboard();
    assert.equal(
      dashboard.projects.find((p) => p.id === demo.DEMO_PROJECT_ID)!.inspections,
      1,
      "archived runs are not counted",
    );
    assert.ok(!dashboard.recentInspections.some((i) => i.id === first.inspection!.id));
  });

  test("a sample walkthrough cannot be sent for analysis", async () => {
    const s = await demo.nextDemoStep();
    await assert.rejects(
      app.inspections.analyzeInspection(s.inspection!.id),
      (e: { status?: number; message: string }) => {
        assert.equal(e.status, 409);
        assert.match(e.message, /Sample inspections/);
        return true;
      },
    );
    assert.equal((await app.store.readDb()).inspections.find((i) => i.id === s.inspection!.id)!.status, "uploaded");
  });

  test("the API route drives the demo and rejects unknown actions", async () => {
    const route = await import("@/app/api/demo/route");
    const post = (json: unknown) => route.POST(request("/api/demo", { method: "POST", json }));
    assert.equal((await body<{ step: number }>(await post({ action: "next" }))).data.step, 1);
    assert.equal((await post({ action: "delete_everything" })).status, 400);
    assert.equal((await body<{ step: number }>(await post({ action: "run_all" }))).data.step, 7);
    assert.equal((await body<{ step: number }>(await post({ action: "reset" }))).data.step, 0);
  });
});
