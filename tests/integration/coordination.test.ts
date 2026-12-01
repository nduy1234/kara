import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { body, bootApp, params, rejectsWith, request, seedTasks, type App } from "./harness";

let app: App;
let defectRoute: typeof import("@/app/api/defects/[id]/route");
let exportRoute: typeof import("@/app/api/punch-list/export/route");
let listRoute: typeof import("@/app/api/defects/route");
let contractorsRoute: typeof import("@/app/api/contractors/route");

before(async () => {
  app = await bootApp({ fakeOpenAI: true });
  defectRoute = await import("@/app/api/defects/[id]/route");
  exportRoute = await import("@/app/api/punch-list/export/route");
  listRoute = await import("@/app/api/defects/route");
  contractorsRoute = await import("@/app/api/contractors/route");
});
after(() => app.shutdown());
beforeEach(() => app.reset());

const findings = [
  { title: "Open junction box", category: "exposed_wiring", severity: "critical", confidence: 0.9 },
  { title: "Diagonal crack at window", category: "wall_crack", severity: "major", confidence: 0.85 },
  { title: "Paint overspray", category: "incomplete_finishing", severity: "minor", confidence: 0.4 },
];

const journal = async () => (await app.store.readDb()).audit;
const contractorFor = async (trade: RegExp) => (await app.store.readDb()).contractors.find((c) => trade.test(c.trade))!;
const patch = (id: string, json: unknown, headers: Record<string, string> = {}) =>
  defectRoute.PATCH(request(`/api/defects/${id}`, { method: "PATCH", json }, headers) as never, params({ id }));

describe("punch-list generation [punch-list-coordination 1–2, repair-coordination 1]", () => {
  test("new findings become prioritized tasks; low confidence goes to human review, not hidden", async () => {
    const { tasks } = await seedTasks(app, findings);
    const [box, crack, paint] = tasks;
    assert.equal(box!.priority, 1, "critical → P1");
    assert.equal(crack!.priority, 2, "major → P2");
    assert.equal(paint!.priority, 4, "low-confidence minor → P4");
    assert.equal(paint!.status, "requires_human_review");

    const list = await app.defects.listDefects({});
    const mine = list.filter((d) => tasks.some((t) => t.id === d.id));
    assert.deepEqual(
      mine.map((d) => d.title),
      ["Open junction box", "Diagonal crack at window", "Paint overspray"],
      "sorted by priority, then severity",
    );
    assert.equal(mine.find((d) => d.title === "Paint overspray")!.belowThreshold, true);
    assert.equal(mine[0]!.suggestedTrade, "Electrical");
    assert.match(mine[0]!.suggestedContractor?.trade ?? "", /Electric/i);
  });

  test("filters by status, severity, category, and project; dismissed work is hidden unless asked for", async () => {
    const { tasks, projectId } = await seedTasks(app, findings);
    await app.defects.updateDefect(tasks[2]!.id, { status: "dismissed", reason: "False positive" });
    const ids = (list: Array<{ id: string }>) => list.map((d) => d.id).filter((id) => tasks.some((t) => t.id === id));
    assert.deepEqual(ids(await app.defects.listDefects({ severity: "critical" })), [tasks[0]!.id]);
    assert.deepEqual(ids(await app.defects.listDefects({ category: "wall_crack" })), [tasks[1]!.id]);
    assert.equal(ids(await app.defects.listDefects({})).length, 2, "dismissed hidden");
    assert.equal(ids(await app.defects.listDefects({ includeDismissed: true })).length, 3);
    assert.deepEqual(ids(await app.defects.listDefects({ status: "dismissed" })), [tasks[2]!.id]);
    assert.equal(ids(await app.defects.listDefects({ projectId: crypto.randomUUID() })).length, 0);
    assert.equal(ids(await app.defects.listDefects({ projectId })).length, 2);
  });

  test("the CSV export neutralizes spreadsheet formulas and quotes cells", async () => {
    await seedTasks(app, [
      { title: '=HYPERLINK("http://evil.example","Click")', description: 'Crack, 2" wide\nnear door' },
    ]);
    const res = await exportRoute.GET(request("/api/punch-list/export"));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/csv/);
    assert.match(
      res.headers.get("content-disposition") ?? "",
      /attachment; filename="phantominspect-punch-list-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    const csv = await res.text();
    const lines = csv.split("\r\n");
    assert.match(lines[0]!, /^ID,Project ID,Project,Inspection ID,Title,/);
    assert.ok(csv.includes(`"'=HYPERLINK(""http://evil.example"",""Click"")"`), "formula prefixed with ' and quoted");
    assert.ok(csv.includes('"Crack, 2"" wide\nnear door"'));
    assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
  });

  test("an invalid filter is 400, not an empty list", async () => {
    const res = await body(await listRoute.GET(request("/api/defects?status=bogus")));
    assert.equal(res.status, 400);
  });

  test("the coordinator plan is read-only and lists tasks awaiting approval", async () => {
    await seedTasks(app, findings);
    const before = (await journal()).length;
    const plan = await app.coordinator.getCoordinatorPlan();
    assert.ok(plan.counts.awaitingApproval >= 2);
    assert.ok(plan.queue.every((item, i) => i === 0 || plan.queue[i - 1]!.action.urgency <= item.action.urgency));
    assert.equal((await journal()).length, before);
  });
});

describe("contractor assignment [repair-coordination 3, punch-list-coordination 5]", () => {
  test("approving with a contractor assigns the task and journals it", async () => {
    const { tasks } = await seedTasks(app, findings);
    const electrician = await contractorFor(/Electric/i);
    const approved = await app.defects.approveTask(tasks[0]!.id, {
      contractorId: electrician.id,
      dueDate: "2027-01-15",
    });
    assert.equal(approved.status, "assigned");
    assert.equal(approved.contractorId, electrician.id);
    assert.equal(approved.dueDate, "2027-01-15");
    assert.ok(approved.approvedAt);
    const event = (await journal()).at(-1)!;
    assert.equal(event.action, "task.approved");
    assert.equal(event.contractorId, electrician.id);
    const workload = (await app.contractors.listContractors()).find((c) => c.id === electrician.id)!;
    assert.ok(workload.open.some((d) => d.id === tasks[0]!.id));
  });

  test("approving without a contractor keeps the task under review", async () => {
    const { tasks } = await seedTasks(app, findings);
    const approved = await app.defects.approveTask(tasks[1]!.id, {});
    assert.equal(approved.status, "awaiting_review");
    assert.ok(approved.approvedAt);
  });

  test("an unknown contractor is 400 and changes nothing", async () => {
    const { tasks } = await seedTasks(app, findings);
    await rejectsWith(
      app.defects.approveTask(tasks[0]!.id, { contractorId: crypto.randomUUID() }),
      400,
      /Unknown contractor/,
    );
    assert.equal((await app.defects.getDefect(tasks[0]!.id))!.defect.status, "awaiting_review");
  });

  test("only tasks under review can be approved", async () => {
    const { tasks } = await seedTasks(app, findings);
    const c = await contractorFor(/Electric/i);
    await app.defects.approveTask(tasks[0]!.id, { contractorId: c.id });
    await app.defects.updateDefect(tasks[0]!.id, { status: "in_progress" });
    await rejectsWith(app.defects.approveTask(tasks[0]!.id, {}), 409, /under review/);
  });

  test("applying coordinator suggestions assigns only what was selected and has a suggestion", async () => {
    const { tasks } = await seedTasks(app, findings);
    const withSuggestion = tasks.filter((t) => t.suggestedContractorId && t.status === "awaiting_review");
    assert.ok(withSuggestion.length > 0);
    const result = await app.defects.applySuggestions([withSuggestion[0]!.id, crypto.randomUUID()], "assign");
    assert.deepEqual(result.applied, [withSuggestion[0]!.id]);
    assert.equal(result.skipped[0]!.reason, "not found");
    const after = (await app.defects.getDefect(withSuggestion[0]!.id))!.defect;
    assert.equal(after.status, "assigned");
    assert.equal(after.contractorId, withSuggestion[0]!.suggestedContractorId);
    assert.ok(after.dueDate);
    assert.equal((await journal()).at(-1)!.action, "coordinator.suggestion_applied");
  });

  test("removing the contractor sends the task back to review", async () => {
    const { tasks } = await seedTasks(app, findings);
    const c = await contractorFor(/Electric/i);
    await app.defects.approveTask(tasks[0]!.id, { contractorId: c.id });
    const back = await app.defects.updateDefect(tasks[0]!.id, { contractorId: null });
    assert.equal(back.status, "awaiting_review");
    assert.equal(back.contractorId, null);
  });

  test("a reminder is a draft: nothing is sent or journaled", async () => {
    const { tasks } = await seedTasks(app, findings);
    const c = await contractorFor(/Electric/i);
    await app.defects.approveTask(tasks[0]!.id, { contractorId: c.id });
    const before = (await journal()).length;
    const draft = await app.coordinator.getReminderDraft(tasks[0]!.id);
    assert.equal(draft.to, c.email);
    assert.match(draft.body, /Open junction box/);
    assert.equal((await journal()).length, before);
    await rejectsWith(app.coordinator.getReminderDraft(tasks[1]!.id), 409, /no assigned contractor/);
  });

  test("a new contractor needs a valid email", async () => {
    const post = (json: unknown) => contractorsRoute.POST(request("/api/contractors", { method: "POST", json }));
    const bad = await body(await post({ name: "A", company: "B", trade: "Paint", email: "not-an-email" }));
    assert.equal(bad.status, 400);
    const good = await body<{ id: string }>(
      await post({ name: "Ana", company: "Brush Co", trade: "Paint", email: "ana@example.com" }),
    );
    assert.equal(good.status, 201);
    assert.equal((await journal()).at(-1)!.action, "contractor.created");
  });
});

describe("repair status transitions [repair-coordination 2, punch-list-coordination 3]", () => {
  test("the contractor path is allowed step by step and each step is journaled", async () => {
    const { tasks } = await seedTasks(app, findings);
    const c = await contractorFor(/Drywall/i);
    const id = tasks[1]!.id;
    await app.defects.approveTask(id, { contractorId: c.id });
    for (const status of ["in_progress", "repair_submitted"] as const) {
      const t = await app.defects.updateDefect(id, { status });
      assert.equal(t.status, status);
      const e = (await journal()).at(-1)!;
      assert.equal(e.action, "defect.updated");
      assert.equal(e.kind, "contractor_update");
    }
  });

  const illegal: Array<[string, string]> = [
    ["awaiting_review", "in_progress"],
    ["awaiting_review", "repair_submitted"],
    ["awaiting_review", "unresolved"],
  ];
  for (const [from, to] of illegal) {
    test(`${from} → ${to} is refused with 409`, async () => {
      const { tasks } = await seedTasks(app, findings);
      await rejectsWith(app.defects.updateDefect(tasks[1]!.id, { status: to as never }), 409, /Cannot move/);
    });
  }

  test("Verification pending can only be set by a follow-up upload", async () => {
    const { tasks } = await seedTasks(app, findings);
    const c = await contractorFor(/Drywall/i);
    await app.defects.approveTask(tasks[1]!.id, { contractorId: c.id });
    await app.defects.updateDefect(tasks[1]!.id, { status: "in_progress" });
    await app.defects.updateDefect(tasks[1]!.id, { status: "repair_submitted" });
    await rejectsWith(
      app.defects.updateDefect(tasks[1]!.id, { status: "verification_pending" }),
      409,
      /follow-up video/,
    );
  });

  test("moving to Assigned needs a contractor", async () => {
    const { tasks } = await seedTasks(app, findings);
    await rejectsWith(app.defects.updateDefect(tasks[1]!.id, { status: "assigned" }), 400, /Assign a contractor/);
  });

  test("dismissing needs a reason, which is saved as a note; a dismissed task can be reopened", async () => {
    const { tasks } = await seedTasks(app, findings);
    await rejectsWith(app.defects.updateDefect(tasks[1]!.id, { status: "dismissed" }), 400, /Give a reason/);
    const dismissed = await app.defects.updateDefect(tasks[1]!.id, {
      status: "dismissed",
      reason: "Shadow, not a crack",
    });
    assert.match(dismissed.notes.at(-1)!.text, /Shadow, not a crack/);
    assert.equal(
      (await app.defects.updateDefect(tasks[1]!.id, { status: "awaiting_review" })).status,
      "awaiting_review",
    );
  });

  test("a low-confidence task can be signed off in person with a reason; safety-critical needs acknowledgment", async () => {
    const { tasks } = await seedTasks(app, [
      { title: "Exposed conductors", category: "exposed_wiring", confidence: 0.3 },
      { title: "Scuff", confidence: 0.3 },
    ]);
    const [wiring, scuff] = tasks;
    assert.equal(wiring!.status, "requires_human_review");
    await rejectsWith(app.defects.updateDefect(scuff!.id, { status: "visually_verified" }), 400, /reason/);
    assert.equal(
      (await app.defects.updateDefect(scuff!.id, { status: "visually_verified", reason: "Checked on site" })).status,
      "visually_verified",
    );
    await rejectsWith(
      app.defects.updateDefect(wiring!.id, { status: "visually_verified", reason: "Checked" }),
      400,
      /acknowledgment/,
    );
    const ok = await app.defects.updateDefect(wiring!.id, {
      status: "visually_verified",
      reason: "Checked",
      acknowledgeSafety: true,
    });
    assert.equal(ok.status, "visually_verified");
  });

  test("a visually verified task is closed to edits but still takes notes", async () => {
    const { tasks } = await seedTasks(app, [{ title: "Scuff", confidence: 0.3 }]);
    await app.defects.updateDefect(tasks[0]!.id, { status: "visually_verified", reason: "Checked on site" });
    await rejectsWith(app.defects.updateDefect(tasks[0]!.id, { priority: 1 }), 409, /closed/);
    await rejectsWith(app.defects.updateDefect(tasks[0]!.id, { status: "awaiting_review" }), 409);
    const note = await app.defects.addTaskNote(tasks[0]!.id, "Owner walked it too");
    assert.equal(note.text, "Owner walked it too");
  });

  test("the PATCH route maps bad input to 4xx: unknown id, malformed id, bad JSON, wrong content type, no changes", async () => {
    const { tasks } = await seedTasks(app, findings);
    assert.equal((await patch(crypto.randomUUID(), { priority: 2 })).status, 404);
    assert.equal((await patch("not-a-uuid", { priority: 2 })).status, 400);
    const badJson = await defectRoute.PATCH(
      request(
        `/api/defects/${tasks[0]!.id}`,
        { method: "PATCH", body: "{not json" },
        { "Content-Type": "application/json" },
      ),
      params({ id: tasks[0]!.id }),
    );
    assert.equal(badJson.status, 400);
    assert.match(((await badJson.json()) as { error: { message: string } }).error.message, /not valid JSON/);
    const textPlain = await defectRoute.PATCH(
      request(
        `/api/defects/${tasks[0]!.id}`,
        { method: "PATCH", body: '{"priority":2}' },
        { "Content-Type": "text/plain" },
      ),
      params({ id: tasks[0]!.id }),
    );
    assert.equal(textPlain.status, 415);
    const empty = await body(await patch(tasks[0]!.id, {}));
    assert.equal(empty.status, 400);
    const cross = await patch(tasks[0]!.id, { priority: 2 }, { Origin: "https://evil.example" });
    assert.equal(cross.status, 403);
    assert.equal((await app.defects.getDefect(tasks[0]!.id))!.defect.priority, 1, "nothing changed");
  });
});
