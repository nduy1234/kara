import path from "node:path";
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

export const FIXTURES = path.resolve(__dirname, "../fixtures");
export const fixture = (name: string) => path.join(FIXTURES, name);

type ApiResult<T> = { data: T };

/**
 * `page` fails the test on any uncaught page error or console error, except for patterns a test
 * declares in `allowedConsoleErrors` (for example the 400 a deliberate bad upload produces).
 */
export const test = base.extend<{ allowedConsoleErrors: RegExp[]; api: Api }>({
  allowedConsoleErrors: [[], { option: true }],
  page: async ({ page, allowedConsoleErrors }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (err) => problems.push(`page error: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const text = msg.text();
      if (!allowedConsoleErrors.some((re) => re.test(text))) problems.push(`console error: ${text}`);
    });
    await use(page);
    expect(problems, "no page errors or unexpected console errors").toEqual([]);
  },
  api: async ({ request }, use) => use(new Api(request)),
});

export { expect };

/** Thin JSON API client for test setup and assertions. */
export class Api {
  constructor(private readonly request: APIRequestContext) {}

  async get<T>(url: string): Promise<T> {
    const res = await this.request.get(url);
    expect(res.ok(), `GET ${url} → ${res.status()}`).toBeTruthy();
    return ((await res.json()) as ApiResult<T>).data;
  }

  async send<T>(method: "POST" | "PUT" | "PATCH", url: string, json: unknown): Promise<T> {
    const res = await this.request.fetch(url, { method, data: json, headers: { "Content-Type": "application/json" } });
    expect(res.ok(), `${method} ${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
    return ((await res.json()) as ApiResult<T>).data;
  }

  async settings() {
    return (await this.get<{ settings: Record<string, unknown> }>("/api/settings")).settings;
  }

  async setSettings(changes: Record<string, unknown>) {
    return this.send("PUT", "/api/settings", { ...(await this.settings()), ...changes });
  }
}

/** Upload a walkthrough through the real UI and wait for the inspection page. */
export async function uploadWalkthrough(page: Page, file = fixture("walkthrough.webm"), title = "E2E walkthrough") {
  await page.goto("/inspections", { waitUntil: "networkidle" });
  await page.locator("#video").setInputFiles(file);
  await expect(page.getByText(/representative frames? ready for analysis/)).toBeVisible({ timeout: 60_000 });
  await page.locator("#title").fill(title);
  await page.locator("#location").fill("Level 2");
  await page.getByRole("button", { name: /Upload and (run demo inspection|inspect)/ }).click();
  await page.waitForURL(/\/inspections\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  return page.url().split("/").pop()!;
}
