#!/usr/bin/env node
// PreToolUse hook (.kiro/hooks/guard-protected-files.json).
// Blocks secret files, application data, and destructive git or shell commands; asks before
// changes to hooks, Kiro settings, the lockfile, the license, and before git push.
// Exit 2 + stderr → Kiro blocks the call and shows the reason to the agent.
// Exit 0 + permissionDecision JSON on stdout → Kiro asks the person to confirm.
import { evaluate } from "./guard-rules.mjs";
import { readEvent, relToRoot, repoRoot, toolCommand, toolPaths } from "./lib.mjs";

const event = await readEvent();
const root = repoRoot(event);
const toolName = String(event.tool_name ?? "");
const input = event.tool_input ?? {};

// Read-only tools only get the secrets check. Unknown tools are treated as writes.
const readOnly =
  /read|list|search|grep|glob|view|find|fetch/i.test(toolName) && !/write|replace|append|edit|delete/i.test(toolName);
const result = evaluate({
  paths: toolPaths(input).map((p) => relToRoot(root, p)),
  command: toolCommand(input),
  write: !readOnly,
});

if (result.decision === "deny") {
  process.stderr.write(`Blocked by guard-protected-files hook: ${result.reason}\n`);
  process.exit(2);
}
if (result.decision === "ask") {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: result.reason,
      },
    }),
  );
}
process.exit(0);
