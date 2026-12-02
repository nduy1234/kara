import { expect, test, type Api } from "./fixtures";
import type { Page } from "@playwright/test";

/** Every page, using seeded sample records for the detail pages. */
async function pages(api: Api): Promise<string[]> {
  const [project] = await api.get<Array<{ id: string }>>("/api/projects");
  const [inspection] = await api.get<Array<{ id: string }>>("/api/inspections");
  const [defect] = await api.get<Array<{ id: string }>>("/api/defects");
  return [
    "/",
    "/projects",
    `/projects/${project!.id}`,
    "/inspections",
    `/inspections/${inspection!.id}`,
    "/defects",
    `/defects/${defect!.id}`,
    "/punch-list",
    "/punch-list?status=requires_human_review",
    "/coordinator",
    "/verification",
    `/verification?defect=${defect!.id}`,
    "/contractors",
    "/audit",
    "/settings",
    "/demo",
  ];
}

/** Elements that make the page scroll sideways, ignoring content inside scroll containers. */
function overflow(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth - vw <= 1) return [];
    const out: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) continue;
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if (["auto", "hidden", "scroll"].includes(ox) && a.getBoundingClientRect().right <= vw + 1) clipped = true;
      }
      if (!clipped && ![...el.children].some((c) => c.getBoundingClientRect().right > vw + 1))
        out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
    }
    return out.slice(0, 5);
  });
}

test("every page renders with a heading, no console errors, and no sideways scrolling [ux-accessibility-responsive]", async ({
  page,
  api,
}) => {
  for (const url of await pages(api)) {
    const res = await page.goto(url, { waitUntil: "networkidle" });
    expect(res?.status(), url).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first(), url).toBeVisible();
    expect(await overflow(page), `${url} overflows`).toEqual([]);
  }
});

test.describe("not found", () => {
  // The browser logs the 404 document response itself as a console error.
  test.use({ allowedConsoleErrors: [/status of 404/] });
  test("no broken internal links on any page", async ({ page, api, request }) => {
    test.skip(test.info().project.name !== "desktop", "same links at every width");
    const hrefs = new Set<string>();
    for (const url of await pages(api)) {
      await page.goto(url, { waitUntil: "networkidle" });
      for (const href of await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!)))
        hrefs.add(href.split("#")[0]!);
    }
    const broken: string[] = [];
    for (const href of hrefs) {
      const res = await request.get(href);
      if (res.status() >= 400) broken.push(`${href} → ${res.status()}`);
    }
    expect(hrefs.size).toBeGreaterThan(20);
    expect(broken).toEqual([]);
  });

  test("tab lists work with the arrow keys [ux-accessibility-responsive]", async ({ page, api }) => {
    test.skip(test.info().project.name !== "desktop", "keyboard");
    const [inspection] = await api.get<Array<{ id: string }>>("/api/inspections");
    await page.goto(`/inspections/${inspection!.id}`, { waitUntil: "networkidle" });
    const tabs = page.getByRole("tablist", { name: "Filter findings" }).getByRole("tab");
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.first()).toHaveAttribute("tabindex", "-1");
  });

  test("an unknown page returns 404 with a way back", async ({ page }) => {
    const res = await page.goto("/does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("link", { name: /dashboard|home|back/i }).first()).toBeVisible();
  });
});

test("pages, API responses, and media carry the security headers [security-privacy-testing 3.3, 4]", async ({
  request,
  api,
}) => {
  const [defect] = await api.get<Array<{ evidenceImage: string | null }>>("/api/defects");
  for (const url of ["/", "/api/settings", `/${defect!.evidenceImage}`]) {
    const res = await request.get(url);
    const h = res.headers();
    expect(h["x-content-type-options"], url).toBe("nosniff");
    expect(h["x-frame-options"], url).toBe("DENY");
    expect(h["referrer-policy"], url).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"], url).toContain("camera=()");
    expect(h["x-powered-by"], url).toBeUndefined();
    expect(h["content-security-policy"], url).toContain("default-src 'self'");
    expect(h["content-security-policy"], url).toContain("frame-ancestors 'none'");
  }
});

test.describe("keyboard access", () => {
  test("the skip link and main navigation work from the keyboard", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "desktop navigation");
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: /skip to/i });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeVisible();
  });
});
