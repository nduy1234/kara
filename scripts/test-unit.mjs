// Unit tests: compile tests/unit (and the source files they import) with tsc, then run them
// with the built-in node:test runner. No test framework dependency.
// Usage: npm run test:unit [-- name ...]   e.g. npm run test:unit -- status coordinator
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const outDir = ".unit-dist";

rmSync(outDir, { recursive: true, force: true });

// Prefer the project's TypeScript; fall back to a tsc on PATH (for environments without node_modules).
let tsc;
try {
  tsc = [process.execPath, require.resolve("typescript/bin/tsc")];
} catch {
  tsc = ["tsc"];
}
// Type errors are reported by `npm run typecheck` (tsconfig.json includes tests); here we only emit.
const compile = spawnSync(tsc[0], [...tsc.slice(1), "-p", "tsconfig.unit.json", "--noCheck"], { stdio: "inherit" });
if (compile.status !== 0) process.exit(compile.status ?? 1);

const only = process.argv.slice(2);
const files = readdirSync(`${outDir}/tests/unit`)
  .filter((f) => f.endsWith(".test.js"))
  .filter((f) => only.length === 0 || only.some((name) => f.startsWith(name)))
  .map((f) => `${outDir}/tests/unit/${f}`);

if (files.length === 0) {
  console.error(`No unit test files matched: ${only.join(", ")}`);
  process.exit(1);
}

const run = spawnSync(process.execPath, ["--require", "./tests/unit/alias.cjs", "--test", ...files], {
  stdio: "inherit",
});
process.exit(run.status ?? 1);
