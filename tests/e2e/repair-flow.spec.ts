import { expect, fixture, test, uploadWalkthrough, type Api } from "./fixtures";

type Task = {
  id: string;
  title: string;
  status: string;
  severity: string;
  category: string;
  contractorId: string | null;
};
type Verification = {
  id: string;
  outcome: string;
  sourceType: string;
  frames: unknown[];
  decisions: Array<{ reason: string }>;
};

const SAFETY =
  /fire|firestop|rated|guardrail|handrail|fall|structural|beam|joist|load|electri|energi[sz]ed|conductor|junction|breaker|gas|egress|smoke|sprinkler/i;
const safetyCritical = (t: Task) =>
  t.severity === "critical" || ["exposed_wiring", "missing_materials"].includes(t.category) || SAFETY.test(t.title);

async function tasksOf(api: Api, inspectionId: string) {
  return (await api.get<{ defects: Task[] }>(`/api/inspections/${inspectionId}`)).defects;
}

async function submit(api: Api, id: string) {
  const [contractor] = await api.get<Array<{ id: string }>>("/api/contractors");
  await api.send("POST", `/api/defects/${id}/approve`, { contractorId: contractor!.id });
  await api.send("PATCH", `/api/defects/${id}`, { status: "in_progress" });
  await api.send("PATCH", `/api/defects/${id}`, { status: "repair_submitted" });
}

const verificationResponse = (page: import("@playwright/test").Page) =>
  page.waitForResponse(
    (r) => /\/api\/defects\/[^/]+\/verifications$/.test(r.url()) && r.request().method() === "POST",
    {
      timeout: 120_000,
    },
  );

test.describe("from finding to verified repair in the browser", () => {
  test.describe.configure({ mode: "serial" });
  let inspectionId: string;

  test("approve and assign a detected defect from its task page [repair-coordination 3]", async ({ page, api }) => {
    inspectionId = await uploadWalkthrough(page, fixture("walkthrough.webm"), "Repair flow walkthrough");
    const task = (await tasksOf(api, inspectionId)).find(
      (t) => t.status === "awaiting_review" || t.status === "requires_human_review",
    )!;
    await page.goto(`/defects/${task.id}`, { waitUntil: "networkidle" });
    const select = page.locator("#review-contractor");
    if (!(await select.inputValue())) await select.selectOption({ index: 1 });
    await page.getByRole("button", { name: "Approve and assign" }).click();
    await expect(page.getByText(/Approved and assigned to/)).toBeVisible();
    const after = await api.get<{ defect: Task }>(`/api/defects/${task.id}`);
    expect(after.defect.status).toBe("assigned");
    expect(after.defect.contractorId).toBeTruthy();
  });

  test("verify a repair with a follow-up video [repair-verification 1–3]", async ({ page, api }) => {
    const task = (await tasksOf(api, inspectionId)).find((t) =>
      ["awaiting_review", "requires_human_review", "assigned"].includes(t.status),
    )!;
    if (task.status !== "assigned") await submit(api, task.id);
    else {
      await api.send("PATCH", `/api/defects/${task.id}`, { status: "in_progress" });
      await api.send("PATCH", `/api/defects/${task.id}`, { status: "repair_submitted" });
    }
    await page.goto(`/verification?defect=${task.id}`, { waitUntil: "networkidle" });
    await page.locator(`#follow-up-${task.id}`).setInputFiles(fixture("follow-up.webm"));
    const response = verificationResponse(page);
    await page.getByRole("button", { name: /Run demo verification|Compare and verify/ }).click({ timeout: 60_000 });
    expect((await response).status()).toBe(201);

    const { verifications } = await api.get<{ verifications: Verification[] }>(`/api/defects/${task.id}`);
    expect(verifications[0]!.sourceType).toBe("video");
    expect(verifications[0]!.frames.length).toBeGreaterThanOrEqual(2);
    await page.goto(`/verification?defect=${task.id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Verification result" })).toBeVisible();
    await expect(
      page
        .getByText(/^(Visually verified|Unresolved|Human review required)$/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(
      page
        .getByRole("note")
        .filter({ hasText: /does not certify building-code compliance/ })
        .first(),
    ).toBeVisible();
  });

  test("one photo is not enough evidence; a person decides with a written reason [repair-verification 4]", async ({
    page,
    api,
  }) => {
    const task = (await tasksOf(api, inspectionId)).find(
      (t) => ["awaiting_review", "requires_human_review"].includes(t.status) && !safetyCritical(t),
    );
    test.skip(!task, "Demo findings for this clip had no further non-safety task");
    await submit(api, task!.id);
    await page.goto(`/verification?defect=${task!.id}`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Photos" }).click();
    await page.locator(`#follow-up-${task!.id}`).setInputFiles([fixture("photo-1.jpg")]);
    await expect(page.getByText(/1 follow-up image/)).toBeVisible();
    const response = verificationResponse(page);
    await page.getByRole("button", { name: /Run demo verification|Compare and verify/ }).click();
    expect((await response).status()).toBe(201);
    await page.goto(`/verification?defect=${task!.id}`, { waitUntil: "networkidle" });
    await expect(page.getByText("Human decision required")).toBeVisible();

    const approve = page.getByRole("button", { name: "Approve as visually verified" });
    await expect(approve).toBeDisabled();
    await page.getByPlaceholder("What you checked and how").fill("Walked the unit; patch is flush and painted");
    await approve.click();
    await expect
      .poll(async () => (await api.get<{ defect: Task }>(`/api/defects/${task!.id}`)).defect.status)
      .toBe("visually_verified");
    const { verifications } = await api.get<{ verifications: Verification[] }>(`/api/defects/${task!.id}`);
    expect(verifications[0]!.outcome, "the original result is kept").toBe("human_review_required");
    expect(verifications[0]!.decisions[0]!.reason).toMatch(/patch is flush/);
  });

  test("download the project report as a PDF and see the verified journal [audit-journal-history 6–7]", async ({
    page,
    api,
  }) => {
    const [project] = await api.get<Array<{ id: string }>>("/api/projects");
    await page.goto(`/projects/${project!.id}`, { waitUntil: "networkidle" });
    const download = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download project report (PDF)" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^phantominspect-.+-RPT-\d{8}-[0-9A-F]{6}\.pdf$/);
    const path = await file.path();
    const { readFileSync } = await import("node:fs");
    const bytes = readFileSync(path!);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(10_000);

    await page.goto("/audit", { waitUntil: "networkidle" });
    await expect(page.getByText("Journal verified.")).toBeVisible();
    await expect(page.getByText(/Generated project report RPT-/).first()).toBeVisible();
  });
});
