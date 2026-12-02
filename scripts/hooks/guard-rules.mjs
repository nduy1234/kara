// Rules for the guard-protected-files hook. Pure: takes repo-relative paths and a shell command,
// returns a decision. Tested by tests/hooks/guard.test.mjs.
//
// deny  → the tool call is blocked and the reason is shown to the agent.
// ask   → the person is asked to confirm.
// allow → nothing happens.
//
// Shell checks are a best-effort heuristic over the command text. They catch the common forms
// (rm -rf, redirects, git flags) but a determined command can evade them; they are a seatbelt,
// not a sandbox. Kiro's own permission prompts and agent `permissions` still apply.

/** Secrets: .env files other than the committed template. */
export function isSecretFile(rel) {
  const base = rel.split("/").pop() ?? "";
  return /^\.env(\..*|\*.*)?$/.test(base) && base !== ".env.example";
}

/** Local database, uploads, and journal. Written only by the running app. */
export function isAppData(rel) {
  return rel === ".data" || rel.startsWith(".data/");
}

const ASK_PATHS = [
  [/^\.kiro\/hooks\//, "changes a Kiro hook"],
  [/^scripts\/hooks\//, "changes a hook script"],
  [/^\.kiro\/settings\//, "changes Kiro settings"],
  [/^package-lock\.json$/, "edits the lockfile by hand (use npm install)"],
  [/^LICENSE$/, "changes the license (the project stays MIT)"],
];

const deny = (reason) => ({ decision: "deny", reason });
const ask = (reason) => ({ decision: "ask", reason });
const ALLOW = { decision: "allow", reason: null };

/** Decide on a file tool call. `write` is false for read-only tools. */
export function checkPaths(paths, { write }) {
  for (const rel of paths) {
    if (isSecretFile(rel))
      return deny(
        `${rel} may contain secrets. Agents must not read or write .env files; use .env.example for documentation.`,
      );
    if (!write) continue;
    if (isAppData(rel))
      return deny(
        `${rel} is application data (database, uploads, journal). Change it only through the app or its API so the journal stays append-only.`,
      );
  }
  if (!write) return ALLOW;
  for (const rel of paths) {
    for (const [re, why] of ASK_PATHS) if (re.test(rel)) return ask(`This ${why}: ${rel}`);
  }
  return ALLOW;
}

/** Split a command line into simple commands on ;, &&, ||, |, and newlines. Quotes are not parsed. */
function segments(command) {
  return command
    .split(/\n|;|&&|\|\||\|/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function words(segment) {
  return segment.split(/\s+/).filter(Boolean);
}

const strip = (w) => w.replace(/^['"]+|['"]+$/g, "");

/** Wrappers that run the next word as the real command. */
const PREFIXES = new Set(["sudo", "command", "exec", "time", "nohup", "env", "xargs"]);

/** The git subcommand, skipping global options such as `-C <dir>` and `-c <key=value>`. */
function gitSubcommand(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "-C" || args[i] === "-c") i++;
    else if (!args[i].startsWith("-")) return args[i];
  }
  return undefined;
}

/** Decide on a shell command. */
export function checkCommand(command) {
  if (typeof command !== "string" || !command.trim()) return ALLOW;
  const text = command;

  // Secrets: any reference to a .env file other than the template.
  for (const token of text.split(/[\s'"=<>|;&()]+/)) {
    if (token && isSecretFile(token.replace(/^\.\//, "")))
      return deny(`The command references ${token}, which may contain secrets.`);
  }

  // Writes into .data/ through redirects or tee.
  if (/(>>?|\btee\b(\s+-a)?)\s*['"]?(\.\/)?\.data(\/|\b)/.test(text)) {
    return deny("The command writes into .data/ (application data). Change data only through the app or its API.");
  }

  let pushes = false;
  for (const seg of segments(text)) {
    const w = words(seg).map(strip);
    while (
      w.length &&
      (PREFIXES.has(w[0]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || (w[0].startsWith("-") && w.length > 1))
    )
      w.shift();
    const cmd = w[0];
    const args = w.slice(1);

    // A command run through a nested shell: check the inner command too.
    if (["bash", "sh", "zsh", "dash"].includes(cmd) && args[0] === "-c") {
      const inner = checkCommand(args.slice(1).join(" "));
      if (inner.decision === "deny") return inner;
      if (inner.decision === "ask") pushes = true;
    }

    if (cmd === "rm") {
      const flags = args.filter((a) => a.startsWith("-")).join(" ");
      const recursive = /(^|\s)-[a-zA-Z]*[rR]|--recursive/.test(flags);
      const targets = args.filter((a) => !a.startsWith("-")).map((a) => a.replace(/^\.\//, "").replace(/\/+$/, ""));
      if (targets.some((t) => isAppData(t))) return deny("The command deletes application data in .data/.");
      if (
        recursive &&
        targets.some((t) => ["/", "~", ".", "..", "*", ".git", ".kiro", "src", ""].includes(t) || t === "/*")
      ) {
        return deny(`Refusing recursive delete of ${targets.join(" ")}.`);
      }
    }

    if ((cmd === "mv" || cmd === "cp") && args.length) {
      const dest =
        args
          .filter((a) => !a.startsWith("-"))
          .at(-1)
          ?.replace(/^\.\//, "") ?? "";
      if (isAppData(dest)) return deny("The command writes into .data/ (application data).");
      if (cmd === "mv" && args.some((a) => isAppData(a.replace(/^\.\//, "").replace(/\/+$/, ""))))
        return deny("The command moves application data out of .data/.");
    }

    if (
      cmd === "sed" &&
      args.some((a) => /^-[a-zA-Z]*i/.test(a)) &&
      args.some((a) => isAppData(a.replace(/^\.\//, "")))
    ) {
      return deny("The command edits application data in .data/ in place.");
    }

    if (cmd === "git") {
      const sub = gitSubcommand(args);
      if (sub === "push") {
        if (
          args.some(
            (a) =>
              a === "-f" ||
              a === "--force" ||
              a.startsWith("--force-with-lease") ||
              a.startsWith("--force-if-includes") ||
              /^\+/.test(a),
          )
        ) {
          return deny("Force-pushing rewrites shared history. Push normally, or ask the person to do it.");
        }
        if (args.includes("--delete") || args.includes("-d")) return deny("Deleting a remote branch needs a person.");
        pushes = true;
      }
      if (sub === "reset" && args.includes("--hard")) return deny("git reset --hard discards uncommitted work.");
      if (sub === "clean" && args.some((a) => /^-[a-zA-Z]*f/.test(a) || a === "--force"))
        return deny("git clean -f deletes untracked files.");
      if (sub === "checkout" && args.includes("--") && args.includes("."))
        return deny("git checkout -- . discards uncommitted work.");
      if (sub === "restore" && !args.includes("--staged") && args.includes("."))
        return deny("git restore . discards uncommitted work.");
      if (sub === "branch" && args.includes("-D"))
        return deny("git branch -D deletes a branch that may not be merged.");
      if (sub === "config" && !args.some((a) => a.startsWith("--get") || a === "--list" || a === "-l"))
        return deny("Agents must not change git configuration.");
      if (args.includes("--no-verify")) return deny("Skipping git hooks with --no-verify is not allowed.");
    }
  }

  if (pushes) return ask("The command pushes to the remote repository.");
  return ALLOW;
}

/** Combine file and shell checks. The most restrictive decision wins. */
export function evaluate({ paths = [], command = null, write = true }) {
  const results = [checkPaths(paths, { write }), checkCommand(command)];
  return results.find((r) => r.decision === "deny") ?? results.find((r) => r.decision === "ask") ?? ALLOW;
}
