import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

/**
 * Automated accessibility scan (axe-core, WCAG 2.1 A and AA rules) of every page, including the
 * guided demo after it has run. Serious and critical violations fail the test; the full list is
 * attached to the report.
 */
test("no serious or critical accessibility violations on any page [ux-accessibility-responsive]", async ({
  page,
  api,
}) => {
  test.skip(test.info().project.name !== "desktop", "one scan is enough");
  test.setTimeout(180_000);
  await api.send("POST", "/api/demo", { action: "run_all" });
  const [project] = await api.get<Array<{ id: string }>>("/api/projects");
  const [inspection] = await api.get<Array<{ id: string }>>("/api/inspections");
  const [defect] = await api.get<Array<{ id: string }>>("/api/defects");
  const urls = [
    "/",
    "/demo",
    "/projects",
    `/projects/${project!.id}`,
    "/inspections",
    `/inspections/${inspection!.id}`,
    "/defects",
    `/defects/${defect!.id}`,
    "/punch-list",
    "/coordinator",
    "/verification",
    `/verification?defect=${defect!.id}`,
    "/contractors",
    "/audit",
    "/settings",
  ];
  const problems: string[] = [];
  const all: string[] = [];
  for (const url of urls) {
    await page.goto(url, { waitUntil: "networkidle" });
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const v of result.violations) {
      const line = `${url} ${v.impact} ${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target.join(" ")}`;
      all.push(line);
      if (v.impact === "serious" || v.impact === "critical") problems.push(line);
    }
  }
  await test.info().attach("axe violations", { body: all.join("\n") || "none", contentType: "text/plain" });
  expect(problems).toEqual([]);
});
