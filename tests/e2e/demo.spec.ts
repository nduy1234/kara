import { expect, test } from "./fixtures";

test.describe("Project Riverside guided demo [demo-experience]", () => {
  test.describe.configure({ mode: "serial" });

  test("step through all seven steps, then reset and run again", async ({ page }) => {
    await page.goto("/demo", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: "PhantomInspect Construction Demo: Project Riverside" }),
    ).toBeVisible();
    await expect(page.getByText("Sample data.").first()).toBeVisible();

    // Start clean whatever an earlier test left behind.
    const reset = page.getByRole("button", { name: "Reset demo" });
    if (await reset.isEnabled()) {
      await reset.click();
      await expect(page.getByRole("button", { name: /^Step 1:/ })).toBeVisible();
    }

    for (let n = 1; n <= 7; n++) {
      await page.getByRole("button", { name: new RegExp(`^Step ${n}:`) }).click();
      await expect(
        page.getByRole("button", { name: n < 7 ? new RegExp(`^Step ${n + 1}:`) : "Demo complete" }),
      ).toBeVisible();
    }
    await expect(page.getByText("Sample illustration").first()).toBeVisible();
    await expect(page.getByText("Confidence (simulated) 92%")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(
      "2 of 3 defects visually verified. One issue still requires attention.",
    );
    await expect(page.getByText("Visually verified").first()).toBeVisible();
    await expect(page.getByText("Unresolved").first()).toBeVisible();

    await page.getByRole("button", { name: "Reset demo" }).click();
    await expect(page.getByRole("button", { name: /^Step 1:/ })).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
    await page.getByRole("button", { name: "Run all remaining steps" }).click();
    await expect(page.getByRole("status")).toHaveText(/^2 of 3 defects visually verified/);
  });
});
