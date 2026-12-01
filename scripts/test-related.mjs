#!/usr/bin/env node
// Run only the tests affected by a change.
//
//   node scripts/test-related.mjs src/lib/domain/status.ts      tests that import this file, directly or not
//   node scripts/test-related.mjs --changed                     tests affected by uncommitted changes
//   node scripts/test-related.mjs --from-hook                   Kiro PostFileSave hook: file from stdin, else --changed
//   add --list to print the selection without running it, --node-only to skip hook-script tests
//
// A unit or integration test is related when the changed file is in its import graph (static and
// dynamic imports, `@/` alias and relative paths). Changed test files run themselves; changes to
// shared test support run the whole suite; hook scripts run the hook tests. UI files that no Node
// test imports are covered by the Playwright suite, which needs a production build, so it is listed
// as a reminder instead of run.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { changedFiles, readEvent, relToRoot, repoRoot, toolPaths } from "./hooks/lib.mjs";

const args = process.argv.slice(2);
const listOnly = args.includes("--list");
// --node-only: leave hook-script tests to the caller (validate.mjs runs them without node_modules).
const nodeOnly = args.includes("--node-only");
const root = repoRoot();

async function targets() {
  if (args.includes("--from-hook")) {
    const event = await readEvent();
    const named = [
      ...toolPaths(event.tool_input ?? {}),
      ...toolPaths(event),
      ...(Array.isArray(event.files) ? event.files : []),
    ].filter((p) => typeof p === "string");
    if (named.length) return named.map((p) => relToRoot(root, p));
    return changedFiles(root);
  }
  if (args.includes("--changed")) return changedFiles(root);
  return args.filter((a) => !a.startsWith("--")).map((p) => relToRoot(root, p));
}

/* ---------- import graph ---------- */

const IMPORT_RE =
  /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;
const EXTENSIONS = ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"];

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(root, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(root, fromFile)), spec);
  else return null;
  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return relToRoot(root, candidate);
  }
  return null;
}

const graphCache = new Map();
function closure(file) {
  if (graphCache.has(file)) return graphCache.get(file);
  const seen = new Set([file]);
  const stack = [file];
  while (stack.length) {
    const current = stack.pop();
    let text;
    try {
      text = readFileSync(path.join(root, current), "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(IMPORT_RE)) {
      const dep = resolveImport(current, m[1] ?? m[2] ?? m[3]);
      if (dep && !seen.has(dep)) {
        seen.add(dep);
        stack.push(dep);
      }
    }
  }
  graphCache.set(file, seen);
  return seen;
}

const testsIn = (dir, suffix) =>
  existsSync(path.join(root, dir))
    ? readdirSync(path.join(root, dir))
        .filter((f) => f.endsWith(suffix))
        .map((f) => `${dir}/${f}`)
    : [];

/* ---------- selection ---------- */

const changed = (await targets()).filter((f) => !f.startsWith("../"));
const nodeTests = [...testsIn("tests/unit", ".test.ts"), ...testsIn("tests/integration", ".test.ts")];
const hookTests = testsIn("tests/hooks", ".test.mjs");
const selected = new Map(); // test file → reason
const add = (test, reason) => selected.has(test) || selected.set(test, reason);
const uncovered = [];

for (const file of changed) {
  if (nodeTests.includes(file) || hookTests.includes(file)) {
    add(file, "changed");
    continue;
  }
  if (/^tests\/support\//.test(file) || file === "tsconfig.test.json" || file === "scripts/run-tests.mjs") {
    for (const t of nodeTests) add(t, `test support ${file} changed`);
    continue;
  }
  if (/^tests\/(unit|integration)\/[^/]+\.ts$/.test(file)) {
    const suite = file.split("/")[1];
    for (const t of nodeTests.filter((t) => t.startsWith(`tests/${suite}/`) && closure(t).has(file)))
      add(t, `imports ${file}`);
    continue;
  }
  if (
    /^scripts\/hooks\//.test(file) ||
    file === "scripts/check-specs.mjs" ||
    file === "scripts/check-kiro-config.mjs"
  ) {
    for (const t of hookTests) add(t, `hook script ${file} changed`);
    continue;
  }
  if (!/\.(ts|tsx|mjs|js)$/.test(file)) continue;
  const hits = nodeTests.filter((t) => closure(t).has(file));
  for (const t of hits) add(t, `depends on ${file}`);
  if (hits.length === 0 && /^src\//.test(file)) uncovered.push(file);
}

const nodeSelected = [...selected.keys()].filter((t) => t.endsWith(".test.ts"));
const hookSelected = nodeOnly ? [] : [...selected.keys()].filter((t) => t.endsWith(".test.mjs"));

if (selected.size === 0) {
  console.log(changed.length ? "No Node tests depend on the changed files." : "No changed files.");
} else {
  console.log(`Related tests (${selected.size}):`);
  for (const [t, why] of selected) console.log(`  ${t}  (${why})`);
}
if (uncovered.length) {
  console.log(`Covered only by the browser suite (npm run build && npm run test:e2e): ${uncovered.join(", ")}`);
}
if (listOnly || selected.size === 0) process.exit(0);

let status = 0;
if (nodeSelected.length) {
  const r = spawnSync(process.execPath, ["scripts/run-tests.mjs", "--files", ...nodeSelected], {
    cwd: root,
    stdio: "inherit",
  });
  status ||= r.status ?? 1;
}
if (hookSelected.length) {
  const r = spawnSync(process.execPath, ["--test", ...hookSelected], { cwd: root, stdio: "inherit" });
  status ||= r.status ?? 1;
}
process.exit(status);
