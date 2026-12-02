// Tests for the validate-on-stop and format-on-edit hook scripts, run in a throwaway git repo
// that has the hook scripts but no node_modules.
// Run: npm run test:hooks
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let dir;

const git = (...args) => {
  const r = spawnSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
};
const validate = (...args) => {
  const r = spawnSync(process.execPath, ["scripts/hooks/validate.mjs", ...args], {
    cwd: dir,
    input: JSON.stringify({ hook_event_name: "Stop", cwd: dir }),
    encoding: "utf8",
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
};
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
};

const spec = (ref) => {
  write(
    ".kiro/specs/demo/requirements.md",
    "### Requirement 1: Demo\n\n#### Acceptance Criteria\n\n1. THE SYSTEM SHALL work.\n",
  );
  write(".kiro/specs/demo/design.md", "# Design\n");
  write(".kiro/specs/demo/tasks.md", `- [ ] 1. Do it\n  - _Requirements: ${ref}_\n`);
};

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), "phantom-hooks-"));
  for (const f of ["scripts/hooks", "scripts/check-specs.mjs", "scripts/check-kiro-config.mjs"]) {
    cpSync(path.join(repo, f), path.join(dir, f), { recursive: true });
  }
  write("package.json", '{ "name": "fixture", "private": true }\n');
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "base");
});

after(() => rmSync(dir, { recursive: true, force: true }));

describe("validate.mjs (Stop hook)", () => {
  test("does nothing when there are no changes", () => {
    const r = validate();
    assert.equal(r.code, 0);
    assert.equal(r.stdout, "");
    assert.equal(r.stderr, "");
  });

  test("a broken spec reference fails with a summary the agent can act on", () => {
    spec("1.1, 1.3");
    const r = validate();
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Spec traceability failed/);
    assert.match(r.stderr, /references 1\.3, which does not exist/);
    assert.equal(r.stdout, "", "Stop hook stdout is reserved for JSON decisions");
  });

  test("passes once fixed, then skips unchanged work", () => {
    spec("1.1");
    const first = validate();
    assert.equal(first.code, 0, first.stderr);
    assert.match(first.stderr, /check passed|checks passed/);
    const second = validate();
    assert.equal(second.code, 0);
    assert.equal(second.stderr, "", "second run should be skipped by the fingerprint");
  });

  test("reports skipped checks when dependencies are not installed", () => {
    write("src/a.ts", "export const a = 1;\n");
    const r = validate();
    assert.equal(r.code, 0);
    assert.match(
      r.stderr,
      /skipped Prettier, ESLint, TypeScript, Related tests because dependencies are not installed/,
    );
  });
});

describe("format-changed.mjs (PostToolUse hook)", () => {
  test("exits 0 quietly without Prettier installed", () => {
    const r = spawnSync(process.execPath, ["scripts/hooks/format-changed.mjs"], {
      cwd: dir,
      input: JSON.stringify({
        hook_event_name: "PostToolUse",
        cwd: dir,
        tool_name: "fs_write",
        tool_input: { path: "src/a.ts" },
      }),
      encoding: "utf8",
    });
    assert.equal(r.status, 0);
    assert.equal(r.stderr, "");
  });
});
