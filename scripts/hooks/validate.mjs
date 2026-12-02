#!/usr/bin/env node
// Validation used by two Kiro hooks and runnable by hand:
//   Stop          (.kiro/hooks/validate-on-stop.json)     node scripts/hooks/validate.mjs
//   PostTaskExec  (.kiro/hooks/validate-after-task.json)  node scripts/hooks/validate.mjs --full
//
// Default mode checks only what the uncommitted changes touch; --full checks the whole repo.
// Checks: Prettier, ESLint, TypeScript, the unit and integration tests related to the change (all of them
// with --full), hook-script tests, spec traceability, Kiro config.
// On failure it exits 1 with a summary on stderr, which a Stop hook hands back to the agent so it
// keeps working. stdout stays empty because Kiro reads a Stop hook's stdout as a JSON decision.
// Checks that need node_modules are skipped (and reported) when dependencies are not installed.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { changedFiles, projectBin, readEvent, repoRoot, run, tail } from "./lib.mjs";

const full = process.argv.includes("--full");
const event = await readEvent();
const root = repoRoot(event);
const log = (msg) => process.stderr.write(`${msg}\n`);

const changed = full ? null : changedFiles(root);
if (changed && changed.length === 0) process.exit(0);

// Skip when nothing changed since the last successful run.
const stampFile = (() => {
  const r = run(root, "git", ["rev-parse", "--git-path", "phantom-validate.ok"]);
  return r.ok ? path.resolve(root, r.output) : null;
})();
const fingerprint = changed
  ? createHash("sha256")
      .update(run(root, "git", ["diff", "HEAD", "--binary"]).output)
      .update(
        changed
          .map(
            (f) =>
              `${f}\0${existsSync(path.join(root, f)) ? readFileSync(path.join(root, f)).toString("base64") : "deleted"}`,
          )
          .join("\0"),
      )
      .digest("hex")
  : null;
if (fingerprint && stampFile && existsSync(stampFile) && readFileSync(stampFile, "utf8") === fingerprint)
  process.exit(0);

const touches = (re) => full || changed.some((f) => re.test(f));
const prettier = projectBin(root, "prettier/bin/prettier.cjs");
const tsc = projectBin(root, "typescript/bin/tsc");
const eslint = projectBin(root, "eslint/bin/eslint.js");
const node = process.execPath;

/** [name, applies, needs node_modules, command, args] */
const formattable = full
  ? ["."]
  : changed.filter((f) => /\.(ts|tsx|js|mjs|cjs|jsx|json|css)$/.test(f) && existsSync(path.join(root, f)));
const lintable = full ? ["."] : formattable.filter((f) => /\.(ts|tsx|js|mjs|cjs|jsx)$/.test(f));
const hookTests = existsSync(path.join(root, "tests/hooks"))
  ? readdirSync(path.join(root, "tests/hooks"))
      .filter((f) => f.endsWith(".test.mjs"))
      .map((f) => `tests/hooks/${f}`)
  : [];
const checks = [
  [
    "Prettier",
    formattable.length > 0,
    prettier,
    () => [node, prettier, "--check", "--ignore-unknown", "--log-level", "warn", ...formattable],
  ],
  [
    "ESLint",
    lintable.length > 0,
    eslint,
    () => [node, eslint, "--max-warnings", "0", "--no-warn-ignored", ...lintable],
  ],
  ["TypeScript", touches(/\.(ts|tsx)$|^tsconfig.*\.json$|^package\.json$/), tsc, () => [node, tsc, "--noEmit"]],
  full
    ? ["Unit and integration tests", true, tsc, () => [node, "scripts/run-tests.mjs", "unit", "integration"]]
    : [
        "Related tests",
        touches(
          /^(src|tests\/(unit|integration|support))\/.*\.(ts|tsx|cjs)$|^scripts\/run-tests\.mjs$|^tsconfig\.test\.json$/,
        ),
        tsc,
        () => [node, "scripts/test-related.mjs", "--changed", "--node-only"],
      ],
  [
    "Hook script tests",
    hookTests.length > 0 && touches(/^(scripts\/hooks|tests\/hooks)\//),
    true,
    () => [node, "--test", ...hookTests],
  ],
  ["Spec traceability", touches(/^\.kiro\/specs\//), true, () => [node, "scripts/check-specs.mjs"]],
  [
    "Kiro config",
    touches(/^\.kiro\/(agents|hooks|steering)\/|^scripts\/hooks\//),
    true,
    () => [node, "scripts/check-kiro-config.mjs"],
  ],
];

const failures = [];
const skipped = [];
let ran = 0;
for (const [name, applies, available, command] of checks) {
  if (!applies) continue;
  if (!available) {
    skipped.push(name);
    continue;
  }
  const [cmd, ...args] = command();
  const r = run(root, cmd, args);
  ran++;
  if (!r.ok) failures.push(`## ${name} failed\n$ ${[path.basename(cmd), ...args].join(" ")}\n${tail(r.output, 40)}`);
}

if (skipped.length)
  log(`validate: skipped ${skipped.join(", ")} because dependencies are not installed (run npm install).`);
if (failures.length) {
  log(
    `validate: ${failures.length} check${failures.length === 1 ? "" : "s"} failed. Fix these before finishing.\n\n${failures.join("\n\n")}`,
  );
  process.exit(1);
}
if (ran > 0) log(`validate: ${ran} check${ran === 1 ? "" : "s"} passed${full ? " (full)" : ""}.`);
if (fingerprint && stampFile && skipped.length === 0) writeFileSync(stampFile, fingerprint);
process.exit(0);
