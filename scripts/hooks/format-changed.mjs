#!/usr/bin/env node
// PostToolUse hook (.kiro/hooks/format-on-edit.json).
// Runs Prettier on the file an agent just wrote. Never fails the tool call: formatting problems
// (usually a syntax error) are reported on stderr and caught later by validate-on-stop.
// Skips quietly when dependencies are not installed.
import { existsSync } from "node:fs";
import path from "node:path";
import { projectBin, readEvent, relToRoot, repoRoot, run, toolPaths } from "./lib.mjs";

const FORMATTABLE = /\.(ts|tsx|js|mjs|cjs|jsx|json|css)$/;

const event = await readEvent();
const root = repoRoot(event);
const prettier = projectBin(root, "prettier/bin/prettier.cjs");
if (!prettier) process.exit(0);

const files = toolPaths(event.tool_input ?? {})
  .map((p) => relToRoot(root, p))
  .filter((rel) => !rel.startsWith("../") && FORMATTABLE.test(rel) && existsSync(path.join(root, rel)));
if (files.length === 0) process.exit(0);

// --ignore-unknown and .prettierignore keep generated and data files untouched.
const r = run(root, process.execPath, [prettier, "--write", "--ignore-unknown", "--log-level", "warn", ...files]);
if (!r.ok) process.stderr.write(`Prettier could not format ${files.join(", ")}:\n${r.output}\n`);
process.exit(0);
