// Tests for the guard-protected-files hook: the rules, and the stdin/exit-code protocol Kiro uses.
// Run: node --test tests/hooks/
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCommand, checkPaths, evaluate, isSecretFile } from "../../scripts/hooks/guard-rules.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const guard = path.join(root, "scripts/hooks/guard.mjs");

function runGuard(event) {
  const r = spawnSync(process.execPath, [guard], {
    cwd: root,
    input: JSON.stringify({ cwd: root, ...event }),
    encoding: "utf8",
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe("file rules", () => {
  test("secret files are denied for reads and writes; the template is allowed", () => {
    for (const f of [".env", ".env.local", ".env.production", "config/.env"]) assert.equal(isSecretFile(f), true, f);
    assert.equal(isSecretFile(".env.example"), false);
    assert.equal(isSecretFile("src/lib/env.ts"), false);
    assert.equal(checkPaths([".env.local"], { write: false }).decision, "deny");
    assert.equal(checkPaths([".env.example"], { write: true }).decision, "allow");
  });

  test("application data can be read but not written", () => {
    assert.equal(checkPaths([".data/db.json"], { write: false }).decision, "allow");
    assert.equal(checkPaths([".data/db.json"], { write: true }).decision, "deny");
    assert.equal(checkPaths([".data/uploads/x.jpg"], { write: true }).decision, "deny");
    assert.equal(checkPaths(["src/lib/data.ts"], { write: true }).decision, "allow");
  });

  test("hooks, Kiro settings, the lockfile, and the license need confirmation", () => {
    for (const f of [
      ".kiro/hooks/validate-on-stop.json",
      "scripts/hooks/guard.mjs",
      ".kiro/settings/mcp.json",
      "package-lock.json",
      "LICENSE",
    ]) {
      assert.equal(checkPaths([f], { write: true }).decision, "ask", f);
    }
    assert.equal(checkPaths([".kiro/specs/x/tasks.md"], { write: true }).decision, "allow");
  });
});

describe("shell rules (best-effort)", () => {
  const cases = [
    ["rm -rf /", "deny"],
    ["sudo rm -rf ~", "deny"],
    ["rm -rf .git", "deny"],
    ["rm -r ./", "deny"],
    ["rm .data/db.json", "deny"],
    ["rm -rf .next node_modules .unit-dist", "allow"],
    ["echo '{}' > .data/db.json", "deny"],
    ["cat x | tee -a .data/db.json", "deny"],
    ["sed -i 's/a/b/' .data/db.json", "deny"],
    ["mv .data/db.json /tmp/", "deny"],
    ["node scripts/verify-journal.mjs .data/db.json", "allow"],
    ["cat .env.local", "deny"],
    ["grep KEY .env*", "deny"],
    ["cat .env.example", "allow"],
    ["git status && git diff", "allow"],
    ["git push origin feat/x", "ask"],
    ["git -C kara push", "ask"],
    ["git push --force origin main", "deny"],
    ["git push -f", "deny"],
    ["git push --force-with-lease", "deny"],
    ["git push origin +main", "deny"],
    ["git push origin --delete feat/x", "deny"],
    ["git reset --hard HEAD~1", "deny"],
    ["git reset HEAD file.ts", "allow"],
    ["git clean -fdx", "deny"],
    ["git checkout -- .", "deny"],
    ["git restore --staged .", "allow"],
    ["git branch -D old", "deny"],
    ["git commit --no-verify -m x", "deny"],
    ["git config user.email x@y", "deny"],
    ["git config --get remote.origin.url", "allow"],
    ['bash -c "git reset --hard"', "deny"],
    ["cd kara && FOO=1 git clean -f", "deny"],
    ["npm run typecheck", "allow"],
  ];
  for (const [command, expected] of cases) {
    test(`${command} → ${expected}`, () => assert.equal(checkCommand(command).decision, expected));
  }
});

describe("evaluate", () => {
  test("the most restrictive decision wins", () => {
    assert.equal(evaluate({ paths: ["LICENSE"], command: "git push --force" }).decision, "deny");
    assert.equal(evaluate({ paths: ["LICENSE"], command: null }).decision, "ask");
    assert.equal(evaluate({ paths: ["src/app/page.tsx"], command: null }).decision, "allow");
  });
});

describe("hook protocol", () => {
  test("deny exits 2 with the reason on stderr", () => {
    const r = runGuard({
      hook_event_name: "PreToolUse",
      tool_name: "fs_write",
      tool_input: { path: path.join(root, ".data/db.json"), text: "{}" },
    });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Blocked by guard-protected-files hook: \.data\/db\.json is application data/);
    assert.equal(r.stdout, "");
  });

  test("ask exits 0 with a permission decision on stdout", () => {
    const r = runGuard({
      hook_event_name: "PreToolUse",
      tool_name: "execute_bash",
      tool_input: { command: "git push origin feat/x" },
    });
    assert.equal(r.code, 0);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput.permissionDecision, "ask");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /pushes/);
  });

  test("allow exits 0 silently", () => {
    const r = runGuard({
      hook_event_name: "PreToolUse",
      tool_name: "str_replace",
      tool_input: { path: "src/app/page.tsx", oldStr: "a", newStr: "b" },
    });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, "");
  });

  test("read tools only get the secrets check", () => {
    assert.equal(runGuard({ tool_name: "read_file", tool_input: { path: ".data/db.json" } }).code, 0);
    assert.equal(runGuard({ tool_name: "read_file", tool_input: { path: ".env.local" } }).code, 2);
  });

  test("an empty or malformed event is allowed", () => {
    const r = spawnSync(process.execPath, [guard], { cwd: root, input: "not json", encoding: "utf8" });
    assert.equal(r.status, 0);
  });
});
