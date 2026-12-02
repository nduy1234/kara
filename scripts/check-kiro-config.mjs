// Validate the Kiro configuration committed in .kiro/:
// - agents (.kiro/agents/*.json): known fields only, prompt and resource files exist, tool tags,
//   permission rules, MCP servers, and that no file is writable by more than one agent
// - hooks (.kiro/hooks/*.json): v1 format, known triggers, matchers compile, scripts exist
// - steering (.kiro/steering/*.md): front matter and #[[file:...]] references
// Field names follow https://kiro.dev/docs/custom-agents/configuration-reference and
// https://kiro.dev/docs/hooks. Usage: node scripts/check-kiro-config.mjs [repo-root]
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const kiro = path.join(root, ".kiro");
const problems = [];
const notes = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);
const rel = (p) => path.relative(root, p).split(path.sep).join("/");

/* ---------- glob matching (Kiro permission semantics) ---------- */

const escapeRe = (s) => s.replace(/[.+^${}()|[\]\\]/g, "\\$&");

/** `*` stays within a path segment, `**` crosses segments, `?` is one character, `{a,b}` alternates.
 * A pattern without wildcards also matches everything below it. */
function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        re += "(?:.*/)?";
      } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      re += `(?:${glob
        .slice(i + 1, end)
        .split(",")
        .map(escapeRe)
        .join("|")})`;
      i = end;
    } else if (c === "[") {
      const end = glob.indexOf("]", i + 1);
      re += glob.slice(i, end + 1);
      i = end;
    } else re += escapeRe(c);
  }
  const literal = !/[*?{[]/.test(glob);
  return new RegExp(`^${re}${literal ? "(?:/.*)?" : ""}$`);
}

const matchesAny = (patterns, file) => (patterns ?? []).some((g) => globToRegExp(g.replace(/^\.\//, "")).test(file));

/* ---------- helpers ---------- */

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    fail(rel(file), `is not valid JSON (${err.message})`);
    return null;
  }
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? listFiles(p) : [p];
  });
}

const isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");

/* ---------- agents ---------- */

const AGENT_KEYS = new Set([
  "name",
  "description",
  "prompt",
  "model",
  "tools",
  "excludedTools",
  "toolAliases",
  "includeMcpJson",
  "includePowers",
  "mcpServers",
  "resources",
  "permissions",
  "welcomeMessage",
  "keyboardShortcut",
]);
const LEGACY_AGENT_KEYS = {
  hooks: "inline hooks are CLI-only and the IDE may ignore the whole agent; put hooks in .kiro/hooks/",
  toolsSettings: "legacy field; use permissions.rules",
  allowedTools: "legacy field; use permissions.rules",
};
const TOOL_TAGS = new Set(["read", "write", "shell", "web", "subagent", "@builtin", "@mcp", "*"]);
const CAPABILITIES = new Set([
  "fs_read",
  "fs_write",
  "shell",
  "web_fetch",
  "web_search",
  "mcp",
  "subagent",
  "skill",
  "power",
  "context",
  "diagnostics",
  "sandbox_network",
  "all",
  "builtin",
  "filesystem",
]);
const EFFECTS = new Set(["allow", "ask", "deny"]);
const RESOURCE_LIMITS = { files: 32, chars: 100_000 };

const agentsDir = path.join(kiro, "agents");
const agents = [];
for (const file of listFiles(agentsDir)) {
  const where = rel(file);
  if (file.endsWith(".md")) {
    fail(where, "Markdown files inside .kiro/agents/ are loaded as agents; keep prompt files outside this folder");
    continue;
  }
  if (!file.endsWith(".json")) {
    fail(where, "unexpected file in .kiro/agents/");
    continue;
  }
  if (path.dirname(file) !== agentsDir) {
    fail(where, "agent files belong directly in .kiro/agents/");
    continue;
  }
  const a = readJson(file);
  if (!a) continue;
  const id = path.basename(file, ".json");
  agents.push({ id, file, config: a });

  for (const key of Object.keys(a)) {
    if (LEGACY_AGENT_KEYS[key]) fail(where, `"${key}": ${LEGACY_AGENT_KEYS[key]}`);
    else if (!AGENT_KEYS.has(key)) fail(where, `unknown field "${key}"`);
  }
  if (a.name !== id) fail(where, `"name" must match the file name ("${id}")`);
  if (typeof a.description !== "string" || a.description.length < 30)
    fail(
      where,
      `"description" should say what the agent does and when to use it (Kiro picks sub-agents by description)`,
    );

  if (typeof a.prompt !== "string" || !a.prompt.trim()) fail(where, `"prompt" is required`);
  else if (a.prompt.startsWith("file://")) {
    const p = path.resolve(path.dirname(file), a.prompt.slice("file://".length));
    if (!existsSync(p)) fail(where, `prompt file ${a.prompt} does not exist (resolved to ${rel(p)})`);
    else if (!readFileSync(p, "utf8").trim()) fail(where, `prompt file ${rel(p)} is empty`);
  }

  const servers = a.mcpServers ?? {};
  if (typeof servers !== "object" || Array.isArray(servers)) fail(where, `"mcpServers" must be an object`);
  for (const [name, s] of Object.entries(servers)) {
    if (typeof s.command === "string") {
      if (s.args !== undefined && !isStringArray(s.args))
        fail(where, `mcpServers.${name}.args must be a list of strings`);
      if ((s.args ?? []).some((x) => /@latest$/.test(x)))
        fail(where, `mcpServers.${name}: pin a version instead of @latest`);
    } else if (typeof s.url !== "string") fail(where, `mcpServers.${name} needs "command" or "url"`);
  }
  if (Object.keys(servers).length && a.includeMcpJson === undefined)
    fail(where, `set "includeMcpJson" explicitly (the default is not documented)`);

  if (!isStringArray(a.tools ?? [])) fail(where, `"tools" must be a list of strings`);
  for (const t of a.tools ?? []) {
    if (TOOL_TAGS.has(t) || t.startsWith("subagent/")) continue;
    if (t.startsWith("@")) {
      const server = t.slice(1).split("/")[0];
      if (!(server in servers) && !a.includeMcpJson)
        fail(where, `tool "${t}" refers to MCP server "${server}", which this agent does not configure`);
      continue;
    }
    if (!/^[a-z_]+$/.test(t)) fail(where, `unknown tool "${t}"`);
  }
  for (const name of Object.keys(servers)) {
    if (!(a.tools ?? []).some((t) => t === `@${name}` || t.startsWith(`@${name}/`) || t === "@mcp" || t === "*"))
      fail(where, `MCP server "${name}" is configured but not listed in "tools" as "@${name}"`);
  }

  const rules = a.permissions?.rules ?? [];
  if (a.permissions !== undefined && !Array.isArray(a.permissions.rules))
    fail(where, `"permissions.rules" must be a list`);
  rules.forEach((r, i) => {
    const at = `${where} permissions.rules[${i}]`;
    for (const key of Object.keys(r))
      if (!["capability", "match", "exclude", "effect"].includes(key)) fail(at, `unknown field "${key}"`);
    if (!CAPABILITIES.has(r.capability)) fail(at, `unknown capability "${r.capability}"`);
    if (!EFFECTS.has(r.effect)) fail(at, `effect must be allow, ask, or deny`);
    for (const key of ["match", "exclude"]) {
      if (r[key] !== undefined && !isStringArray(r[key])) fail(at, `"${key}" must be a list of strings`);
    }
    if (r.capability === "shell") {
      for (const g of [...(r.match ?? []), ...(r.exclude ?? [])])
        if (/\*\*|\?|\[/.test(g)) fail(at, `shell pattern "${g}" may only use *`);
    }
  });

  const resources = a.resources ?? [];
  if (!isStringArray(resources)) fail(where, `"resources" must be a list of strings`);
  let files = 0;
  let chars = 0;
  for (const r of resources) {
    if (r.startsWith("skill://")) continue;
    if (!r.startsWith("file://")) {
      fail(where, `resource "${r}" must start with file:// or skill://`);
      continue;
    }
    const p = r.slice("file://".length);
    if (/[*?{[]/.test(p)) {
      notes.push(`${where}: resource glob ${r} is not size-checked`);
      continue;
    }
    const abs = path.join(root, p);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      fail(where, `resource ${r} does not exist`);
      continue;
    }
    files++;
    chars += readFileSync(abs, "utf8").length;
  }
  if (files > RESOURCE_LIMITS.files)
    fail(where, `${files} resource files; Kiro loads at most ${RESOURCE_LIMITS.files}`);
  if (chars > RESOURCE_LIMITS.chars)
    fail(where, `resources total ${chars} characters; Kiro stops loading at ${RESOURCE_LIMITS.chars}`);
}

/* ---------- write ownership: no file may be writable by two agents ---------- */

function writeRules(config) {
  const rules = (config.permissions?.rules ?? []).filter(
    (r) => r.capability === "fs_write" || r.capability === "filesystem",
  );
  return { allow: rules.filter((r) => r.effect === "allow"), deny: rules.filter((r) => r.effect === "deny") };
}

function canWrite(config, file) {
  const { allow, deny } = writeRules(config);
  const hits = (r) => (r.match === undefined || matchesAny(r.match, file)) && !matchesAny(r.exclude, file);
  return allow.some(hits) && !deny.some(hits);
}

const tracked = (() => {
  const r = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" });
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : [];
})();
const owners = agents.filter((a) => writeRules(a.config).allow.length > 0);
const literalPaths = owners.flatMap((a) =>
  writeRules(a.config).allow.flatMap((r) => (r.match ?? []).filter((g) => !/[*?{[]/.test(g))),
);

for (const a of owners) {
  const { allow, deny } = writeRules(a.config);
  if (!deny.some((r) => (r.match ?? []).includes("**"))) {
    fail(
      rel(a.file),
      `fs_write allow rules need a matching deny rule for "**" (with the owned paths in "exclude"), or the agent can write anywhere after a prompt`,
    );
  }
  for (const g of allow.flatMap((r) => r.match ?? [])) {
    const probe = g
      .replace(/\*\*\/?/g, "x/")
      .replace(/\*/g, "x")
      .replace(/\?/g, "x")
      .replace(/\/$/, "/x");
    if (!canWrite(a.config, probe))
      fail(rel(a.file), `owned path "${g}" is blocked by the agent's own deny rule (add it to "exclude")`);
  }
}

for (const file of new Set([...tracked, ...literalPaths])) {
  const writers = owners.filter((a) => canWrite(a.config, file)).map((a) => a.id);
  if (writers.length > 1)
    fail(file, `writable by more than one agent (${writers.join(", ")}); each file needs a single owner`);
}
const ownedCount = tracked.filter((f) => owners.some((a) => canWrite(a.config, f))).length;

/* ---------- hooks ---------- */

const TRIGGERS = new Set([
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "SessionStart",
  "Stop",
  "SubagentStop",
  "UserPromptSubmit",
  "PreTaskExec",
  "PostTaskExec",
  "PreCompact",
  "PostCompact",
  "PostFileCreate",
  "PostFileSave",
  "PostFileDelete",
]);
const WEB_TRIGGERS = new Set(["UserPromptSubmit", "Stop", "SessionStart", "PreToolUse", "PostToolUse"]);
const HOOK_KEYS = new Set(["name", "description", "trigger", "matcher", "action", "timeout", "enabled", "confirm"]);
const hookNames = new Set();
const hooksDir = path.join(kiro, "hooks");
let hookCount = 0;
const ideOnly = [];

for (const file of listFiles(hooksDir)) {
  const where = rel(file);
  if (file.endsWith(".kiro.hook")) {
    fail(where, "legacy .kiro.hook format; use .kiro/hooks/<id>.json with version v1");
    continue;
  }
  if (!file.endsWith(".json")) continue;
  const h = readJson(file);
  if (!h) continue;
  if (h.version !== "v1") fail(where, `"version" must be "v1"`);
  if (!Array.isArray(h.hooks) || h.hooks.length === 0) {
    fail(where, `"hooks" must be a non-empty list`);
    continue;
  }
  h.hooks.forEach((hook, i) => {
    const at = `${where} hooks[${i}]`;
    hookCount++;
    for (const key of Object.keys(hook)) if (!HOOK_KEYS.has(key)) fail(at, `unknown field "${key}"`);
    if (typeof hook.name !== "string" || !hook.name) fail(at, `"name" is required`);
    else if (hookNames.has(hook.name)) fail(at, `duplicate hook name "${hook.name}"`);
    else hookNames.add(hook.name);
    if (!TRIGGERS.has(hook.trigger)) fail(at, `unknown trigger "${hook.trigger}"`);
    else if (!WEB_TRIGGERS.has(hook.trigger)) ideOnly.push(`${hook.name} (${hook.trigger})`);
    if (hook.matcher !== undefined) {
      try {
        new RegExp(hook.matcher);
      } catch (err) {
        fail(at, `matcher is not a valid regex (${err.message})`);
      }
    }
    if (hook.timeout !== undefined && (typeof hook.timeout !== "number" || hook.timeout < 0))
      fail(at, `"timeout" is seconds (a number ≥ 0)`);
    if (hook.enabled !== undefined && typeof hook.enabled !== "boolean") fail(at, `"enabled" must be true or false`);
    const action = hook.action ?? {};
    if (action.type === "command") {
      if (typeof action.command !== "string" || !action.command.trim()) fail(at, `command action needs "command"`);
      const script = /\bnode\s+([^\s;|&]+\.m?js)/.exec(action.command ?? "")?.[1];
      if (script && !existsSync(path.join(root, script))) fail(at, `command runs ${script}, which does not exist`);
    } else if (action.type === "agent") {
      if (typeof action.prompt !== "string" || !action.prompt.trim()) fail(at, `agent action needs "prompt"`);
    } else fail(at, `action.type must be "command" or "agent"`);
  });
}

/* ---------- steering ---------- */

const steeringDir = path.join(kiro, "steering");
let steeringCount = 0;
for (const file of listFiles(steeringDir).filter((f) => f.endsWith(".md"))) {
  steeringCount++;
  const where = rel(file);
  const text = readFileSync(file, "utf8");
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1];
  if (!fm) {
    notes.push(`${where}: no front matter (defaults to always included)`);
  } else {
    const inclusion = /^inclusion:\s*(\S+)/m.exec(fm)?.[1];
    if (!["always", "fileMatch", "manual", "auto"].includes(inclusion ?? ""))
      fail(where, `inclusion must be always, fileMatch, manual, or auto`);
    if (inclusion === "fileMatch" && !/^fileMatchPattern:/m.test(fm))
      fail(where, `fileMatch steering needs fileMatchPattern`);
    if (inclusion === "auto" && !(/^name:/m.test(fm) && /^description:/m.test(fm)))
      fail(where, `auto steering needs name and description`);
  }
  for (const m of text.matchAll(/#\[\[file:([^\]]+)\]\]/g)) {
    if (!existsSync(path.join(root, m[1]))) fail(where, `references ${m[1]}, which does not exist`);
  }
}

/* ---------- report ---------- */

for (const n of notes) console.log(`note  ${n}`);
if (problems.length) {
  console.error(`Kiro config check failed (${problems.length} problem${problems.length === 1 ? "" : "s"}):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(
  `OK  ${agents.length} agents (${ownedCount} tracked files with a single write owner), ${hookCount} hooks, ${steeringCount} steering files.`,
);
if (ideOnly.length) console.log(`    IDE/CLI-only triggers (not run on Kiro Web): ${ideOnly.join(", ")}`);
