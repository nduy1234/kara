// Check the Kiro specs in .kiro/specs for traceability:
// - every spec has requirements.md, design.md, and tasks.md
// - every acceptance criterion is an EARS-style "SHALL" statement
// - every `_Requirements: X.Y_` reference in tasks.md points at a criterion that exists
// - every acceptance criterion is covered by at least one task
// Usage: node scripts/check-specs.mjs [specs-dir]   Exits 1 on any problem.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.argv[2] ?? ".kiro/specs";
const problems = [];
let criteriaTotal = 0;
let refsTotal = 0;

/** Map of "N.M" → criterion text, from "### Requirement N" sections and their numbered criteria. */
function parseCriteria(markdown) {
  const criteria = new Map();
  let req = null;
  let inCriteria = false;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^### Requirement (\d+)\b/.exec(line);
    if (heading) {
      req = heading[1];
      inCriteria = false;
      continue;
    }
    if (/^#### Acceptance Criteria/.test(line)) {
      inCriteria = req !== null;
      continue;
    }
    if (/^#{1,4} /.test(line)) {
      inCriteria = false;
      continue;
    }
    const item = inCriteria ? /^(\d+)\. (.*)$/.exec(line) : null;
    if (item) criteria.set(`${req}.${item[1]}`, item[2]);
  }
  return criteria;
}

/** All `_Requirements: …_` references in a tasks file, with line numbers. */
function parseRefs(markdown) {
  const refs = [];
  markdown.split(/\r?\n/).forEach((line, i) => {
    const m = /_Requirements:\s*([^_]+)_/.exec(line);
    if (!m) return;
    for (const id of m[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean))
      refs.push({ id, line: i + 1 });
  });
  return refs;
}

if (!existsSync(root)) {
  console.error(`No specs directory at ${root}`);
  process.exit(1);
}

const specs = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

for (const spec of specs) {
  const dir = path.join(root, spec);
  const missing = ["requirements.md", "design.md", "tasks.md"].filter((f) => !existsSync(path.join(dir, f)));
  if (missing.length) {
    problems.push(`${spec}: missing ${missing.join(", ")}`);
    continue;
  }
  const criteria = parseCriteria(readFileSync(path.join(dir, "requirements.md"), "utf8"));
  const refs = parseRefs(readFileSync(path.join(dir, "tasks.md"), "utf8"));
  criteriaTotal += criteria.size;
  refsTotal += refs.length;

  if (criteria.size === 0) problems.push(`${spec}: requirements.md has no numbered acceptance criteria`);
  for (const [id, text] of criteria) {
    if (!/\bSHALL\b/.test(text)) problems.push(`${spec}: criterion ${id} has no SHALL statement`);
  }
  for (const r of refs) {
    if (!/^\d+\.\d+$/.test(r.id))
      problems.push(`${spec}/tasks.md:${r.line}: malformed requirement reference "${r.id}"`);
    else if (!criteria.has(r.id)) problems.push(`${spec}/tasks.md:${r.line}: references ${r.id}, which does not exist`);
  }
  const covered = new Set(refs.map((r) => r.id));
  const uncovered = [...criteria.keys()].filter((id) => !covered.has(id));
  if (uncovered.length) problems.push(`${spec}: criteria not covered by any task: ${uncovered.join(", ")}`);
}

if (problems.length) {
  console.error(`Spec check failed (${problems.length} problem${problems.length === 1 ? "" : "s"}):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(
  `OK  ${specs.length} specs, ${criteriaTotal} acceptance criteria, ${refsTotal} task references, all covered.`,
);
