// Unit and integration tests: compile tests/unit and tests/integration (and the source files they
// import) with tsc, then run them with the built-in node:test runner. No test framework dependency.
//
//   node scripts/run-tests.mjs unit                      all unit tests
//   node scripts/run-tests.mjs integration upload        integration tests whose file name starts with "upload"
//   node scripts/run-tests.mjs unit integration          both suites
//   node scripts/run-tests.mjs --files tests/unit/status.test.ts tests/integration/upload.test.ts
//   add --coverage for Node's built-in coverage report (lines, branches, functions per file)
//
// Each test file runs in its own process, so integration tests get their own data directory and store.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const OUT = ".test-dist";
const SUITES = ["unit", "integration"];

const args = process.argv.slice(2);
const coverage = args.includes("--coverage");
const filesAt = args.indexOf("--files");
const explicit = filesAt >= 0 ? args.slice(filesAt + 1).filter((a) => !a.startsWith("--")) : null;
const positional = (filesAt >= 0 ? args.slice(0, filesAt) : args).filter((a) => !a.startsWith("--"));
const suites = positional.filter((a) => SUITES.includes(a));
const names = positional.filter((a) => !SUITES.includes(a));
if (!explicit && suites.length === 0) {
  console.error(`Usage: node scripts/run-tests.mjs <${SUITES.join("|")}>... [name-prefix...] [--coverage]`);
  console.error("       node scripts/run-tests.mjs --files <tests/**/*.test.ts>...");
  process.exit(2);
}

rmSync(OUT, { recursive: true, force: true });

// Prefer the project's TypeScript; fall back to a tsc on PATH (for environments without node_modules).
let tsc;
try {
  tsc = [process.execPath, require.resolve("typescript/bin/tsc")];
} catch {
  tsc = ["tsc"];
}
// Type errors are reported by `npm run typecheck` (tsconfig.json includes tests); here we only emit.
const compile = spawnSync(tsc[0], [...tsc.slice(1), "-p", "tsconfig.test.json", "--noCheck"], { stdio: "inherit" });
if (compile.status !== 0) process.exit(compile.status ?? 1);

const compiled = (source) => path.join(OUT, source.replace(/\.ts$/, ".js"));
let files;
if (explicit) {
  files = explicit.map(compiled).filter((f) => existsSync(f));
} else {
  files = suites.flatMap((suite) => {
    const dir = path.join(OUT, "tests", suite);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((f) => f.endsWith(".test.js"))
      .filter((f) => names.length === 0 || names.some((n) => f.startsWith(n)))
      .map((f) => path.join(dir, f));
  });
}

if (files.length === 0) {
  console.error(`No test files matched${names.length ? `: ${names.join(", ")}` : ""}.`);
  process.exit(1);
}

const run = spawnSync(
  process.execPath,
  [
    "--require",
    "./tests/support/alias.cjs",
    "--test",
    ...(coverage ? ["--experimental-test-coverage", `--test-coverage-include=${OUT}/src/**`] : []),
    ...files,
  ],
  { stdio: "inherit" },
);
process.exit(run.status ?? 1);
