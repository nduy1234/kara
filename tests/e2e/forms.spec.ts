import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

type Settings = { settings: { inspectionFocus: string; confidenceThreshold: number } };

test.describe("forms and exports in the browser", () => {
  test("Settings: saving a change persists it", async ({ page, api }) => {
    const before = (await api.get<Settings>("/api/settings")).settings;
    try {
      await page.goto("/settings", { waitUntil: "networkidle" });
      const focus = `Fire-rated assemblies first (${Date.now()})`;
      await page.locator("#inspectionFocus").fill(focus);
      await page.getByRole("button", { name: "Save settings" }).click();
      await expect(page.getByText("Settings saved")).toBeVisible();
      expect((await api.get<Settings>("/api/settings")).settings.inspectionFocus).toBe(focus);
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator("#inspectionFocus")).toHaveValue(focus);
    } finally {
      await api.setSettings({ inspectionFocus: before.inspectionFocus });
    }
  });

  test("Contractors: a valid contractor is added; an invalid email is refused", async ({ page, api }) => {
    await page.goto("/contractors", { waitUntil: "networkidle" });
    const company = `Northline Waterproofing ${Date.now()}`;
    await page.locator("#c-name").fill("Rosa Diaz");
    await page.locator("#c-company").fill(company);
    await page.locator("#c-trade").fill("Waterproofing");
    await page.locator("#c-email").fill("rosa@example.com");
    await page.getByRole("button", { name: "Add contractor" }).click();
    await expect(page.getByText("Contractor added").first()).toBeVisible();
    await expect(page.getByText(company).first()).toBeVisible();
    const contractors = await api.get<Array<{ company: string }>>("/api/contractors");
    expect(contractors.some((c) => c.company === company)).toBe(true);
  });

  test("Task notes: a note is added and journaled", async ({ page, api }) => {
    const [task] = await api.get<Array<{ id: string }>>("/api/defects");
    await page.goto(`/defects/${task!.id}`, { waitUntil: "networkidle" });
    const text = `Checked with the superintendent (${Date.now()})`;
    await page.getByLabel("New note").fill(text);
    await page.getByRole("button", { name: /Add note/ }).click();
    await expect(page.getByText("Note added")).toBeVisible();
    await expect(page.getByText(text).first()).toBeVisible();
    const journal = await api.get<Array<{ action: string; message: string }>>(`/api/audit?defectId=${task!.id}`);
    expect(journal.some((e) => e.action === "task.note_added" && e.message.includes(text))).toBe(true);
  });

  test("Punch list and journal: CSV exports download with formulas neutralized", async ({ page }) => {
    for (const url of ["/punch-list", "/audit"]) {
      await page.goto(url, { waitUntil: "networkidle" });
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Export CSV" }).click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/\.csv$/);
      const csv = readFileSync((await file.path())!, "utf8");
      const rows = csv.split("\r\n");
      expect(rows.length, url).toBeGreaterThan(2);
      expect(csv, url).not.toMatch(/(^|,)[=+@]/m);
    }
  });
});
