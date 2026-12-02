// Shared helpers for the Kiro hook scripts in this folder.
// Kiro passes hook context as JSON on stdin: hook_event_name, cwd, session_id, and for tool hooks
// tool_name, tool_input (and tool_response for PostToolUse).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * Read the hook event from stdin. Returns {} when stdin is a TTY, empty, not JSON, or stays open
 * without data for `waitMs` (so the scripts also work when run by hand or from CI).
 */
export async function readEvent(waitMs = 1000) {
  if (process.stdin.isTTY) return {};
  const text = await new Promise((resolve) => {
    const chunks = [];
    const done = () => {
      clearTimeout(timer);
      process.stdin.removeAllListeners();
      process.stdin.destroy();
      resolve(Buffer.concat(chunks).toString("utf8").trim());
    };
    const timer = setTimeout(done, waitMs);
    process.stdin.on("data", (c) => {
      chunks.push(c);
      clearTimeout(timer);
    });
    process.stdin.on("end", done);
    process.stdin.on("error", done);
  });
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/** Repository root: the git top level from the event cwd, else the current directory. */
export function repoRoot(event = {}) {
  const cwd = typeof event.cwd === "string" && existsSync(event.cwd) ? event.cwd : process.cwd();
  const r = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : cwd;
}

const PATH_KEYS = ["path", "file_path", "filePath", "targetFile", "target_file", "file", "filename"];

/** File paths named in a tool call's input, whatever the tool calls the field. */
export function toolPaths(toolInput) {
  if (!toolInput || typeof toolInput !== "object") return [];
  const out = [];
  for (const key of PATH_KEYS) if (typeof toolInput[key] === "string") out.push(toolInput[key]);
  for (const key of ["paths", "files"]) {
    if (Array.isArray(toolInput[key])) for (const p of toolInput[key]) if (typeof p === "string") out.push(p);
  }
  return out;
}

/** The shell command in a tool call's input, if any. */
export function toolCommand(toolInput) {
  if (!toolInput || typeof toolInput !== "object") return null;
  for (const key of ["command", "cmd", "script"]) if (typeof toolInput[key] === "string") return toolInput[key];
  return null;
}

/** Path relative to the repo root, with forward slashes. Paths outside the repo keep a leading "../". */
export function relToRoot(root, p) {
  return path.relative(root, path.resolve(root, p)).split(path.sep).join("/");
}

/** Files changed in the working tree: tracked changes against HEAD (including deletions) and untracked files. */
export function changedFiles(root) {
  const run = (args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : [];
  };
  return [
    ...new Set([...run(["diff", "--name-only", "HEAD"]), ...run(["ls-files", "--others", "--exclude-standard"])]),
  ];
}

/** Resolve a binary from the project's node_modules, or null when dependencies are not installed. */
export function projectBin(root, request) {
  try {
    return createRequire(path.join(root, "package.json")).resolve(request);
  } catch {
    return null;
  }
}

/** Run a command and capture output. */
export function run(root, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...opts });
  return { ok: r.status === 0, status: r.status, output: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

/** Last `n` lines of a block of text. */
export function tail(text, n = 30) {
  const lines = text.split("\n");
  return lines.length > n ? ["…", ...lines.slice(-n)].join("\n") : text;
}
