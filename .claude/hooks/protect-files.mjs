#!/usr/bin/env node
// Claude Code PreToolUse hook: protects .env files and the commands that apply migrations.
// Contract: reads the event JSON from stdin; exit 0 = allow, exit 2 = block (the stderr
// message is shown to Claude). If the input cannot be read, it blocks (fails closed).
// Docs: https://code.claude.com/docs/en/hooks-guide
//
// What it blocks:
//   1. Writing or reading real .env files (.env, .env.local, .env.production, ...).
//      Examples (.env.example, .env.sample, .env.template) pass.
//   2. Applying migrations or writing to the database (see REPO.bashRules, REPO.mcpBlocked).
//   3. Printing secrets (cat .env, printenv, echo $TOKEN).
//   4. Editing this hook or .claude/settings*.json from Claude (removing its own protection).
// What it lets through on purpose: reading any other file, creating and editing migration
// files for review, tests, builds, git, gh pr create.
//
// Limits (no Bash hook is a sandbox): a script that reads .env inside (node script.js),
// `node -e`, variables built by hand or an obfuscated binary are invisible from here.
// That is why settings.json also has permissions.deny, and why CLAUDE.md says it too.
// Details: .claude/hooks/README.md.

import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------
// Per-repo configuration (the only part that changes between repos)
// ---------------------------------------------------------------------------
/* REPO-CONFIG-START */
const REPO = {
  lang: "es",
  // Versionados a propósito: solo variables VITE_ públicas, sin secretos.
  envAllowBasenames: [".env.development", ".env.production"],
  // Herramientas MCP que escriben en Neon, borran ramas o devuelven la connection string.
  // Se habilitan con CLAUDE_ALLOW_MCP_DB_WRITE=1 al lanzar `claude` (solo lo hace Lucas).
  // Nunca se habilitan con el override: exponen secretos o borran/pausan el proyecto.
  mcpNever:
    /^mcp__.*__(get_connection_string|call_api|get_realtime_secret|create_credential|rotate_\w+|delete_project|delete_postgres_\w+|reset_postgres_role_password)$/,
  mcpBlocked:
    /^mcp__.*__(run_sql|run_sql_transaction|prepare_database_migration|complete_database_migration|complete_query_tuning|get_connection_string|call_api|explain_sql_statement|restore_snapshot|finalize_branch_restore|set_default_branch|create_credential|get_realtime_secret|deploy_function|(delete|rotate|reset|revoke)_\w+)$/,
  // (cmd, args, h) => motivo | null. cmd ya viene sin wrappers ni ruta.
  bashRules(cmd, args, h) {
    // Scripts de mantenimiento que se conectan a Neon (README: "One-off maintenance scripts").
    // Se compara el nombre del archivo (no la ruta): `cd scripts && node init-db.mjs` también cuenta.
    const scripts = /(^|[/.])(init-db\.mjs|seed-[\w-]+\.m?[jt]s|backfill-[\w-]+\.m?[jt]s|import-[\w-]+\.m?[jt]s|fix-repertoire-[\w-]+\.m?[jt]s|recover-games-from-manifest\.m?[jt]s|extract-concepts-from-study\.m?[jt]s|position_diagnostics(\.py)?)$/;
    if (h.runsScript(cmd, args, scripts) || h.isScript(cmd, scripts)) {
      return "ese script se conecta a la base de Neon";
    }
    return null;
  },
};
/* REPO-CONFIG-END */

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
const MSG = {
  es: {
    prefix: "Bloqueado por .claude/hooks/protect-files.sh",
    envWrite: (p) => `no se escriben archivos .env reales (${p}). Usá .env.example para documentar variables y pedile a Lucas que cargue los valores.`,
    envRead: (p) => `no se leen ni se imprimen archivos .env reales (${p}): tienen secretos. Para saber qué variables existen, leé .env.example (si el repo no tiene uno, pedile a Lucas la lista de nombres).`,
    guard: (p) => `${p} es parte de las protecciones de Claude Code y no se edita desde Claude. Lo cambia Lucas a mano, en un PR.`,
    secretEcho: "no se imprimen secretos del entorno. Usá el nombre de la variable, nunca su valor.",
    grepAll: "grep recursivo sobre el directorio entero lee los .env reales y muestra sus valores. Buscá en una carpeta concreta (src/, app/), usá rg (no mira archivos ocultos) o agregá --exclude='.env*'.",
    sql: (tool) => `${tool} con SQL que escribe o cambia el esquema. Las lecturas (select/with/explain) pasan; lo demás necesita el OK exacto de Lucas y lo corre él (o arranca la sesión con CLAUDE_ALLOW_MCP_DB_WRITE=1).`,
    envDump: "printenv, env, export y declare sin argumentos imprimen todas las variables, secretos incluidos.",
    db: (why) => `${why}. Aplicar migraciones o escribir en la base necesita el OK exacto de Lucas y lo hace él. Escribir el archivo de migración para el PR sí se puede.`,
    mcpNever: (tool) => `${tool} expone secretos, borra o pausa el proyecto o llama a la API cruda. No se habilita ni con CLAUDE_ALLOW_MCP_DB_WRITE=1: lo hace Lucas en su terminal.`,
    mcp: (tool) => `${tool} escribe en la base o despliega. Necesita el OK exacto de Lucas; si lo dio, que lance la sesión con CLAUDE_ALLOW_MCP_DB_WRITE=1.`,
    parse: "no pude leer la entrada del hook; por seguridad bloqueo la acción.",
  },
  en: {
    prefix: "Blocked by .claude/hooks/protect-files.sh",
    envWrite: (p) => `real .env files are never written (${p}). Document variables in .env.example and ask Lucas to set the values.`,
    envRead: (p) => `real .env files are never read or printed (${p}): they hold secrets. To see which variables exist, read .env.example (if the repo has none, ask Lucas for the list of names).`,
    guard: (p) => `${p} is part of the Claude Code guardrails and is not edited from Claude. Lucas changes it by hand, in a PR.`,
    secretEcho: "environment secrets are never printed. Refer to the variable by name, never by value.",
    grepAll: "a recursive grep over the whole directory reads the real .env files and prints their values. Search a specific folder (src/, app/), use rg (it skips hidden files) or add --exclude='.env*'.",
    sql: (tool) => `${tool} with SQL that writes or changes the schema. Reads (select/with/explain) pass; anything else needs Lucas's exact go-ahead and he runs it (or starts the session with CLAUDE_ALLOW_MCP_DB_WRITE=1).`,
    envDump: "printenv, bare env, export and declare print every variable, secrets included.",
    db: (why) => `${why}. Applying migrations or writing to the database needs Lucas's exact go-ahead and he runs it. Writing the migration file for the PR is fine.`,
    mcpNever: (tool) => `${tool} exposes secrets, deletes or pauses the project, or calls the raw API. It is not enabled even with CLAUDE_ALLOW_MCP_DB_WRITE=1: Lucas does it from his own terminal.`,
    mcp: (tool) => `${tool} writes to the database or deploys. It needs Lucas's exact go-ahead; if given, he starts the session with CLAUDE_ALLOW_MCP_DB_WRITE=1.`,
    parse: "could not read the hook input; blocking the action to be safe.",
  },
}[REPO.lang];

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const EXAMPLE_SUFFIX = /\.(example|sample|template|dist|d\.ts)$/i;
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|SERVICE_ROLE|PEPPER|PRIVATE_KEY|ACCESS_KEY|DATABASE_URL|POSTGRES_URL|CREDENTIAL)/i;
const GUARD_PATH = /(^|\/)\.claude\/(settings(\.local)?\.json|hooks(\/|$))/;

function norm(p) {
  return String(p ?? "").replace(/\\/g, "/");
}
function base(p) {
  const s = norm(p).replace(/\/+$/, "");
  return s.slice(s.lastIndexOf("/") + 1);
}

const GLOB_SAMPLES = [".env", ".env.local", ".env.production", ".env.development", ".envrc"];

/** {a,b} -> [a, b] (a few nesting levels are enough here) */
function expandBraces(s, depth = 0) {
  const m = /\{([^{}]*,[^{}]*)\}/.exec(s);
  if (!m || depth > 3) return [s];
  const out = [];
  for (const alt of m[1].split(",")) out.push(...expandBraces(s.slice(0, m.index) + alt + s.slice(m.index + m[0].length), depth + 1));
  return out.slice(0, 64);
}

function globMatchesSample(pattern) {
  let re = "^";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const j = pattern.indexOf("]", i + 1);
      if (j === -1) re += "\\[";
      else {
        re += pattern.slice(i, j + 1);
        i = j;
      }
    } else re += c.replace(/[.+^${}()|\\]/g, "\\$&");
  }
  re += "$";
  try {
    const r = new RegExp(re, "i");
    return GLOB_SAMPLES.some((x) => r.test(x));
  } catch {
    return false;
  }
}

/** Does the token point at a real .env file (not an example)? Understands globs (.e*, .*) and braces. */
function isEnvPath(token) {
  if (!token) return false;
  const t = norm(token).replace(/[)"';]+$/, "");
  for (const variant of expandBraces(t)) {
    const b = base(variant);
    const lower = b.toLowerCase();
    const hasGlob = /[*?[]/.test(b);
    // .env, .env.local, .env.production.local, .envrc and globs that reach them (.env*, .e*, .*)
    const looksEnv =
      lower === ".env" ||
      lower === ".envrc" ||
      lower.startsWith(".env.") ||
      (lower.startsWith(".env") && hasGlob) ||
      (lower.startsWith(".") && hasGlob && globMatchesSample(b));
    if (!looksEnv) continue;
    if (EXAMPLE_SUFFIX.test(lower)) continue;
    if (REPO.envAllowBasenames.includes(b)) continue;
    return true;
  }
  return false;
}

function isGuardPath(p) {
  return GUARD_PATH.test(norm(p));
}

function realish(p, cwd) {
  const abs = path.resolve(cwd || process.cwd(), String(p));
  try {
    return fs.realpathSync(abs);
  } catch {
    try {
      return path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs));
    } catch {
      return abs;
    }
  }
}

// ---------------------------------------------------------------------------
// Shell tokenizer (just enough to recognise commands; it executes nothing)
// ---------------------------------------------------------------------------
const SEP_OPS = new Set([";", "&&", "||", "|", "|&", "&", "\n", "(", ")"]);

function tokenize(src) {
  const toks = [];
  const subs = [];
  let cur = "";
  let inWord = false;
  const push = () => {
    if (inWord) toks.push({ t: "w", v: cur });
    cur = "";
    inWord = false;
  };
  const op = (v) => {
    push();
    toks.push({ t: "op", v });
  };
  const balanced = (i, open, close) => {
    // i points just after the opening "("; returns the index of the closing one
    let depth = 1;
    let j = i;
    let q = null;
    while (j < src.length && depth > 0) {
      const c = src[j];
      if (q) {
        if (c === "\\" && q === '"') j++;
        else if (c === q) q = null;
      } else if (c === "'" || c === '"') q = c;
      else if (c === "\\") j++;
      else if (c === open) depth++;
      else if (c === close) depth--;
      j++;
    }
    return depth === 0 ? j - 1 : src.length;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === " " || c === "\t" || c === "\r") {
      push();
      i++;
    } else if (c === "\n") {
      op("\n");
      i++;
    } else if (c === "#" && !inWord) {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "\\") {
      if (n === "\n") {
        i += 2;
      } else {
        cur += n ?? "";
        inWord = true;
        i += 2;
      }
    } else if (c === "'") {
      const j = src.indexOf("'", i + 1);
      const end = j === -1 ? src.length : j;
      cur += src.slice(i + 1, end).replace(/\$/g, "\uE000"); // $ does not expand inside single quotes; analyze() restores it when re-analysing
      inWord = true;
      i = end + 1;
    } else if (c === '"') {
      i++;
      inWord = true;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < src.length) {
          cur += src[i + 1];
          i += 2;
        } else if (src[i] === "$" && src[i + 1] === "(") {
          const e = balanced(i + 2, "(", ")");
          subs.push(src.slice(i + 2, e));
          cur += src.slice(i, e + 1);
          i = e + 1;
        } else if (src[i] === "`") {
          const e = src.indexOf("`", i + 1);
          const end = e === -1 ? src.length : e;
          subs.push(src.slice(i + 1, end));
          cur += src.slice(i, end + 1);
          i = end + 1;
        } else {
          cur += src[i++];
        }
      }
      i++;
    } else if (c === "$" && (n === "'" || n === '"')) {
      i++; // $'...' and $"...": the $ is not part of the name
    } else if (c === "$" && n === "(") {
      const e = balanced(i + 2, "(", ")");
      subs.push(src.slice(i + 2, e));
      cur += src.slice(i, e + 1);
      inWord = true;
      i = e + 1;
    } else if (c === "`") {
      const e = src.indexOf("`", i + 1);
      const end = e === -1 ? src.length : e;
      subs.push(src.slice(i + 1, end));
      cur += src.slice(i, end + 1);
      inWord = true;
      i = end + 1;
    } else if ((c === "<" || c === ">") && n === "(") {
      const e = balanced(i + 2, "(", ")");
      subs.push(src.slice(i + 2, e));
      cur += src.slice(i, e + 1);
      inWord = true;
      i = e + 1;
    } else if (c === ">" || c === "<" || (c === "&" && n === ">")) {
      let v = c;
      let k = i + 1;
      while (k < src.length && /[<>&|]/.test(src[k]) && v.length < 3) {
        if (src[k] === "&" && !(v.endsWith(">") || v.endsWith("<"))) break;
        v += src[k++];
      }
      op(v);
      i = k;
    } else if (c === "&" && n === "&") {
      op("&&");
      i += 2;
    } else if (c === "|" && (n === "|" || n === "&")) {
      op(c + n);
      i += 2;
    } else if (c === ";" || c === "|" || c === "&" || c === "(" || c === ")") {
      op(c);
      i++;
    } else {
      cur += c;
      inWord = true;
      i++;
    }
  }
  push();
  return { toks, subs };
}

/** Does the line that opens the heredoc feed a shell (bash <<EOF, cat <<EOF | sh)? */
function hostIsShell(host) {
  const { toks } = tokenize(host);
  let words = [];
  const segs = [];
  for (const t of toks) {
    if (t.t === "op" && SEP_OPS.has(t.v)) {
      segs.push(words);
      words = [];
    } else if (t.t === "w") words.push(t.v);
  }
  segs.push(words);
  return segs.some((w) => {
    const { cmd, args } = resolve(w);
    return cmd && SHELLS.has(cmd) && !args.some((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
  });
}

/** Pulls out heredoc bodies (they are data, not commands). Returns the rest and the bodies. */
function stripHeredocs(src) {
  const lines = src.split("\n");
  const out = [];
  const bodies = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = /<<(-?)\s*(["']?)([A-Za-z_][\w-]*)\2/.exec(line);
    out.push(line);
    if (!m || line.includes("<<<")) continue;
    const dash = m[1] === "-";
    let end = -1;
    for (let k = i + 1; k < lines.length; k++) {
      const l = dash ? lines[k].replace(/^\t+/, "") : lines[k];
      if (l === m[3]) {
        end = k;
        break;
      }
    }
    if (end === -1) continue;
    bodies.push({ host: line.slice(0, m.index), body: lines.slice(i + 1, end).join("\n") });
    i = end;
  }
  return { main: out.join("\n"), bodies };
}

// ---------------------------------------------------------------------------
// Wrappers and runners
// ---------------------------------------------------------------------------
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "ash"]);
const RUNNERS = new Set(["node", "nodejs", "tsx", "ts-node", "bun", "deno", "python", "python3", "ruby"]);
const RUNNER_VALUE_FLAGS = new Set(["--env-file", "--env-file-if-exists", "-r", "--require", "--import", "--loader", "--experimental-loader", "--conditions", "-C", "--tsconfig"]);
const GREP_CMDS = new Set(["grep", "egrep", "fgrep", "rg", "ag", "ack"]);
const GREP_VALUE_FLAGS = new Set(["-m", "-A", "-B", "-C", "-t", "-T", "-d", "-D", "-e", "--regexp", "--max-count", "--type", "--max-depth"]);
// flags whose value is a path or a file glob (rg -g .env* skips .gitignore)
const GREP_PATH_FLAGS = new Set(["-g", "--glob", "--iglob", "--include", "--exclude-from", "--ignore-file", "-f", "--file"]);
const SAFE_CMDS = new Set(["ls", "stat", "test", "[", "[[", "file", "echo", "printf", "wc", "du", "basename", "dirname", "realpath", "readlink", "true", "false", "which", "type"]);
const SAFE_GIT = new Set(["check-ignore", "ls-files", "status", "commit", "log", "rev-parse", "branch", "remote", "fetch", "worktree"]);
const WRITERS = new Set(["rm", "mv", "cp", "tee", "truncate", "touch", "ln", "dd", "install", "chmod", "chown", "sed", "perl", "awk", "sponge", "unlink", "rsync"]);
const KEYWORDS = new Set(["{", "}", "!", "if", "then", "else", "elif", "fi", "do", "done", "while", "until", "time"]);

function skipFlags(words, i, valued = new Set()) {
  while (i < words.length && words[i].startsWith("-") && words[i] !== "--") {
    i += valued.has(words[i]) ? 2 : 1;
  }
  if (words[i] === "--") i++;
  return i;
}

const WRAPPERS = {
  env: (w, i) => {
    while (i < w.length && (w[i].startsWith("-") || /^[A-Za-z_]\w*=/.test(w[i]))) {
      i += ["-u", "-C", "-S", "--unset", "--chdir"].includes(w[i]) ? 2 : 1;
    }
    return i;
  },
  command: (w, i) => (/^-[vV]$/.test(w[i] ?? "") ? w.length : skipFlags(w, i)),
  builtin: (w, i) => i,
  exec: (w, i) => skipFlags(w, i, new Set(["-a"])),
  nohup: (w, i) => i,
  setsid: (w, i) => skipFlags(w, i),
  caffeinate: (w, i) => skipFlags(w, i, new Set(["-t", "-w"])),
  unbuffer: (w, i) => skipFlags(w, i),
  time: (w, i) => skipFlags(w, i),
  sudo: (w, i) => skipFlags(w, i, new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-U", "-r", "-t"])),
  doas: (w, i) => skipFlags(w, i, new Set(["-u", "-C"])),
  nice: (w, i) => skipFlags(w, i, new Set(["-n"])),
  ionice: (w, i) => skipFlags(w, i, new Set(["-c", "-n", "-p"])),
  stdbuf: (w, i) => skipFlags(w, i),
  timeout: (w, i) => skipFlags(w, i, new Set(["-s", "-k", "--signal", "--kill-after"])) + 1,
  xargs: (w, i) => skipFlags(w, i, new Set(["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "-R", "-S"])),
  watch: (w, i) => skipFlags(w, i, new Set(["-n", "-d", "-p"])),
  npx: (w, i) => skipFlags(w, i, new Set(["-p", "--package", "--cache", "--userconfig"])),
  bunx: (w, i) => skipFlags(w, i),
  pnpx: (w, i) => skipFlags(w, i),
  npm: (w, i) => (["exec", "x"].includes(w[i]) ? skipFlags(w, i + 1, new Set(["-p", "--package"])) : -1),
  pnpm: (w, i) => (["dlx", "exec", "x"].includes(w[i]) ? skipFlags(w, i + 1) : -1),
  yarn: (w, i) => (["dlx", "exec"].includes(w[i]) ? skipFlags(w, i + 1) : -1),
  bun: (w, i) => (w[i] === "x" ? skipFlags(w, i + 1) : -1),
};

function resolve(words) {
  let i = 0;
  const assigns = [];
  let bareEnv = false;
  for (let guard = 0; guard < 20; guard++) {
    while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i]) || KEYWORDS.has(words[i]))) {
      if (!KEYWORDS.has(words[i])) assigns.push(words[i]);
      i++;
    }
    if (i >= words.length) return { cmd: null, args: [], assigns, bareEnv, wrapperWords: words };
    const b = base(words[i]);
    const w = WRAPPERS[b];
    if (!w) break;
    const j = w(words, i + 1);
    if (j < 0) break; // npm/pnpm/yarn/bun without exec/dlx: it is the command itself
    if (b === "env" && j >= words.length) bareEnv = true;
    i = j;
  }
  if (i >= words.length) return { cmd: null, args: [], assigns, bareEnv, wrapperWords: words };
  const wrapperWords = words.slice(0, i).filter((w) => !/^[A-Za-z_]\w*=/.test(w));
  let cmd = base(words[i]).replace(/(?<=.)@[^@/]*$/, ""); // npx supabase@latest
  let args = words.slice(i + 1);
  // node node_modules/.bin/drizzle-kit migrate  ->  drizzle-kit migrate
  if (RUNNERS.has(cmd)) {
    const s = firstScript(args);
    if (s >= 0 && /(^|\/)(node_modules\/|\.bin\/)/.test(norm(args[s]))) {
      cmd = base(args[s]);
      args = args.slice(s + 1);
    }
  }
  return { cmd, args, assigns, bareEnv, wrapperWords };
}

function firstScript(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-e" || a === "-p" || a === "--eval" || a === "--print" || a === "-c") return -1;
    if (a.startsWith("-")) {
      if (RUNNER_VALUE_FLAGS.has(a)) i++;
      continue;
    }
    return i;
  }
  return -1;
}

const helpers = {
  positionals(args) {
    const out = [];
    for (const a of args) if (!a.startsWith("-")) out.push(a);
    return out;
  },
  /** consecutive non-flag word pairs: `--workdir x db push` -> ["x db", "db push"] */
  pairs(args) {
    const p = helpers.positionals(args);
    return p.slice(0, -1).map((x, i) => `${x} ${p[i + 1]}`);
  },
  /** Is the command itself an executable script matching the regex? (./scripts/x.py) */
  isScript(cmd, re) {
    return re.test(cmd);
  },
  /** Is cmd a runner (node, tsx, python...) executing a script that matches the regex? */
  runsScript(cmd, args, re) {
    if (!RUNNERS.has(cmd)) return false;
    const s = firstScript(args);
    return s >= 0 && re.test(norm(args[s]));
  },
  /** npm/pnpm/yarn/bun script names: `npm run X`, `pnpm X`, `yarn X` */
  npmScript(cmd, args) {
    if (!["npm", "pnpm", "yarn", "bun"].includes(cmd)) return null;
    const p = helpers.positionals(args);
    if (["run", "run-script"].includes(p[0])) return p[1] ?? null;
    return cmd === "npm" ? null : (p[0] ?? null);
  },
};

// ---------------------------------------------------------------------------
// Analysis of a Bash command
// ---------------------------------------------------------------------------
/** Returns a reason (string) if it must be blocked, or null. */
function analyze(script, depth = 0) {
  if (depth > 6 || !script) return null;
  script = script.replace(/\uE000/g, "$");
  const { main, bodies } = stripHeredocs(script);
  for (const b of bodies) {
    if (hostIsShell(b.host)) {
      const r = analyze(b.body, depth + 1);
      if (r) return r;
    }
  }
  const { toks, subs } = tokenize(main);
  for (const s of subs) {
    const r = analyze(s, depth + 1);
    if (r) return r;
  }
  // Split into segments and separate redirections.
  let words = [];
  let redirs = [];
  const segs = [];
  const flush = () => {
    if (words.length || redirs.length) segs.push({ words, redirs });
    words = [];
    redirs = [];
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === "op") {
      if (SEP_OPS.has(t.v)) flush();
      else if (/^(<<|<<<)$/.test(t.v)) i++; // delimiter or here-string: data
      else if (/^(&>|&>>|>|>>|>\||<|>&|<&)$/.test(t.v)) {
        const nx = toks[i + 1];
        if (nx && nx.t === "w") {
          redirs.push({ op: t.v, target: nx.v });
          i++;
        }
      }
    } else words.push(t.v);
  }
  flush();
  // find . -name '.env*' | xargs cat: find only lists names, but xargs then reads them
  const resolved = segs.map((sg) => resolve(sg.words));
  const findEnv = resolved.find((r) => r.cmd === "find" && r.args.some((x) => isEnvPath(x)));
  if (findEnv && resolved.some((r) => r.cmd === "xargs" || (r.wrapperWords ?? []).includes("xargs"))) return MSG.envRead(".env*");
  for (const seg of segs) {
    const r = analyzeSegment(seg, depth);
    if (r) return r;
  }
  return null;
}

function analyzeSegment({ words, redirs }, depth) {
  // 1) Redirections
  for (const r of redirs) {
    if (isEnvPath(r.target)) {
      return r.op.startsWith("<") ? MSG.envRead(base(r.target)) : MSG.envWrite(base(r.target));
    }
    if (isGuardPath(r.target) && !r.op.startsWith("<")) return MSG.guard(norm(r.target));
  }
  const { cmd, args, assigns, bareEnv, wrapperWords } = resolve(words);
  if (!cmd) {
    // f=.env; cat "$f": building the name in a variable is a way around the check
    for (const a of assigns) if (isEnvPath(a.slice(a.indexOf("=") + 1))) return MSG.envRead(base(a.slice(a.indexOf("=") + 1)));
    return bareEnv ? MSG.envDump : null;
  }
  // xargs -a .env, sudo -u ..., etc.: a .env between the wrapper and the command
  for (const w of wrapperWords ?? []) if (isEnvPath(w)) return MSG.envRead(base(w));

  // 2) Nested shells: bash -c "...", eval "..."
  if (SHELLS.has(cmd)) {
    const k = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
    if (k >= 0 && args[k + 1] != null) {
      const r = analyze(args[k + 1], depth + 1);
      if (r) return r;
    }
  }
  if (cmd === "eval") {
    const r = analyze(args.join(" "), depth + 1);
    if (r) return r;
  }
  if (cmd === "find" || cmd === "xargs") {
    const k = args.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a));
    if (k >= 0) {
      const rest = [];
      for (const a of args.slice(k + 1)) {
        if (a === ";" || a === "+") break;
        rest.push(a);
      }
      const r = analyze(rest.join(" "), depth + 1);
      if (r) return r;
    }
  }

  // 2b) Inline code (node -e, python -c): blocked if it names a real .env as text.
  if (RUNNERS.has(cmd)) {
    const k = args.findIndex((a) => ["-e", "-p", "-c", "--eval", "--print"].includes(a));
    const code = k >= 0 ? (args[k + 1] ?? "") : "";
    for (const m of code.matchAll(/["'`/\\](\.env(?:\.[\w.-]+)?)["'`]/g)) {
      if (isEnvPath(m[1])) return MSG.envRead(m[1]);
    }
  }

  // 3) Dumping the environment / printing secrets
  if (cmd === "printenv" && (args.length === 0 || args.some((a) => SECRET_NAME.test(a)))) return MSG.envDump;
  if (cmd === "env" && bareEnv) return MSG.envDump;
  if (cmd === "export" || cmd === "declare" || cmd === "typeset") {
    const bare = !args.some((a) => !a.startsWith("-"));
    if (args.some((a) => /^-[a-zA-Z]*p/.test(a)) || (bare && !args.some((a) => /^-[a-zA-Z]*[fF]/.test(a)))) return MSG.envDump;
  }
  if (cmd === "set" && args.length === 0) return MSG.envDump;
  if ((cmd === "echo" || cmd === "printf") && args.some((a) => /\$\{?[A-Za-z_]*(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|SERVICE_ROLE|PEPPER|PRIVATE_KEY|ACCESS_KEY|DATABASE_URL|POSTGRES_URL|CREDENTIAL)/i.test(a))) {
    return MSG.secretEcho;
  }

  // 4) Protected files: writes
  if (WRITERS.has(cmd) && args.some((a) => isGuardPath(a))) {
    if (cmd !== "sed" && cmd !== "perl" && cmd !== "awk") return MSG.guard(args.find(isGuardPath));
    if (args.some((a) => /^-[a-zA-Z]*i/.test(a) || a === "--in-place")) return MSG.guard(args.find(isGuardPath));
  }

  // 4b) git does not revert or delete the protections
  if (cmd === "git" && ["checkout", "restore", "rm", "mv", "clean", "stash", "reset", "switch"].includes(helpers.positionals(args)[0]) && args.some((a) => isGuardPath(a))) {
    return MSG.guard(args.find((a) => isGuardPath(a)));
  }

  // 5) .env files in arguments
  let rest = args;
  let grepQuiet = false;
  if (GREP_CMDS.has(cmd)) {
    // -q/-l/-c print no content (only status, names or counts): checking whether a variable is defined is legitimate
    const letters = args.filter((a) => /^-[A-Za-z]+$/.test(a)).join("");
    const quietSet = cmd === "rg" ? /[qlc]/ : /[qlLc]/;
    grepQuiet = quietSet.test(letters) || args.some((a) => /^--(quiet|silent|files-with-matches|files-without-match|count)$/.test(a));
  }
  if (GREP_CMDS.has(cmd) && !grepQuiet) {
    // the first non-flag argument is the pattern, not a file (unless -e/-f/--regexp)
    const explicit = args.some((a) => a === "-e" || a === "-f" || a.startsWith("--regexp") || a.startsWith("--file"));
    rest = [];
    let patternSeen = explicit;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith("-")) {
        rest.push(a);
        if (GREP_PATH_FLAGS.has(a)) {
          if (args[i + 1] != null) rest.push(args[i + 1]);
          i++;
        } else if (GREP_VALUE_FLAGS.has(a)) i++;
      } else if (!patternSeen) patternSeen = true;
      else rest.push(a);
    }
  }
  if (GREP_CMDS.has(cmd) && !grepQuiet) {
    const family = ["grep", "egrep", "fgrep"].includes(cmd);
    const recursive = family
      ? args.some((a) => /^-[A-Za-z]*[rR][A-Za-z]*$/.test(a) || /^--(recursive|dereference-recursive|directories=recurse)$/.test(a))
      : args.some((a) => /^(--hidden|--unrestricted|-u+|-\.)$/.test(a));
    if (recursive) {
      const cwdAbs = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
      const targets = rest.filter((a) => !a.startsWith("-"));
      const broad = (t) =>
        /^(\.\/?)+$/.test(t) || /^(\.\.\/?)+$/.test(t) || ["*", "/", "~", "~/", ".*"].includes(t) || /^\$\{?(PWD|HOME|CLAUDE_PROJECT_DIR)\}?\/?$/.test(t) || path.resolve(t.startsWith("~") ? "/__home__" : t) === cwdAbs;
      const j = args.join(" ");
      const excluded = /--exclude[= ]\S*\.env/.test(j) || /(--glob|--iglob|-g)[= ]!\S*\.env/.test(j);
      if ((targets.length === 0 || targets.some(broad)) && !excluded) return MSG.grepAll;
    }
  }
  const safe =
    grepQuiet ||
    SAFE_CMDS.has(cmd) ||
    (cmd === "git" && SAFE_GIT.has(helpers.positionals(args)[0])) ||
    (cmd === "find" && !args.some((a) => /^-(exec|execdir|ok|okdir|delete|fprint\w*)$/.test(a)));
  if (!safe) {
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      const prev = rest[i - 1] ?? "";
      if (/^--?env-file(-if-exists)?$/.test(prev)) continue; // loading variables does not print them
      if (GREP_CMDS.has(cmd) && (/^--exclude(-dir)?=/.test(a) || /^--exclude(-dir)?$/.test(prev))) continue; // excluding .env is exactly what we want
      if (cmd === "gh" && /^(-b|--body|-t|--title|-m|--message)$/.test(prev)) continue; // PR/issue text, not a file
      if (cmd === "gh" && /^--(body|title|message)=/.test(a)) continue;
      // curl -d @.env, dd of=.env, --include=.env, -F f=@.env
      let cands = [a, a.replace(/^@/, "")];
      const eq = a.indexOf("=");
      if (eq > 0) {
        if (a.startsWith("-") && /env-?file/i.test(a.slice(0, eq))) continue;
        cands = [a.slice(eq + 1).replace(/^@/, "")];
      }
      for (const c of cands) {
        if (isEnvPath(c)) return MSG.envRead(base(c));
        if (/(^|\/)proc\/[^/]+\/environ$/.test(norm(c))) return MSG.envDump;
      }
    }
  }

  // 6) Migrations and database (common and per-repo rules)
  let why = commonDbRules(cmd, args, assigns) ?? REPO.bashRules(cmd, args, helpers);
  if (!why && ["yarn", "pnpm", "bun", "npm"].includes(cmd)) {
    // `pnpm supabase db push`, `yarn drizzle-kit migrate`: the package manager runs the local binary
    const p = [...args];
    while (p.length && p[0].startsWith("-")) p.shift();
    if (["run", "run-script", "exec", "x"].includes(p[0])) p.shift();
    if (p.length) {
      const bin = p[0].replace(/(?<=.)@[^@/]*$/, "");
      why = commonDbRules(bin, p.slice(1), assigns) ?? REPO.bashRules(bin, p.slice(1), helpers);
    }
  }
  if (why) return MSG.db(why);
  return null;
}

const T = (es, en) => (REPO.lang === "es" ? es : en);

function commonDbRules(cmd, args, assigns) {
  const joined = args.join(" ") + " " + assigns.join(" ");
  if (cmd === "psql" || cmd === "pg_restore") {
    const local = /(^|[\s@/=:])(localhost|127\.0\.0\.1|\[?::1\]?)([\s:/]|$)/.test(joined);
    const remote = /(supabase|neon\.tech|pooler|amazonaws|vercel-storage)/i.test(joined);
    if (!local || remote) return T(`${cmd} puede escribir en una base real`, `${cmd} can write to a real database`);
  }
  if (cmd === "neonctl" || cmd === "neon") {
    // global flags with a value (--project-id x) shift the position: every word pair is checked
    const sub = helpers.pairs(args).find((x) => /^(branches (delete|reset|restore|set-default)|projects delete|databases delete|roles (delete|reset-password))$/.test(x));
    if (sub || helpers.positionals(args).includes("connection-string")) return T(`${cmd} ${sub ?? "connection-string"} cambia o expone la base de Neon`, `${cmd} ${sub ?? "connection-string"} changes or exposes the Neon database`);
  }
  if (cmd === "vercel" || cmd === "vc") {
    const sub = helpers.pairs(args).find((x) => /^env (pull|add|rm|remove|update)$/.test(x));
    if (sub) return T(`vercel ${sub} escribe o cambia variables de entorno`, `vercel ${sub} writes or changes environment variables`);
    if (helpers.positionals(args).includes("pull")) return T("vercel pull baja las variables de entorno (secretos) a archivos locales", "vercel pull downloads the environment variables (secrets) into local files");
  }
  return null;
}

/** Does this SQL write or change the schema? Ignores comments and text literals. */
function sqlWrites(sql) {
  const q = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''");
  return /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|vacuum|reindex|refresh|merge|lock|call|do|notify|reset|comment\s+on|set\s+(role|session))\b|\b(set_config|setval|nextval|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|lo_import|lo_export|dblink\w*|pg_read_file)\s*\(/i.test(q);
}

// ---------------------------------------------------------------------------
// Entry point: PreToolUse event
// ---------------------------------------------------------------------------
function decide(ev) {
  const tool = ev.tool_name ?? "";
  const input = ev.tool_input ?? {};
  const cwd = ev.cwd || process.cwd();

  if (tool === "Bash") {
    return analyze(String(input.command ?? ""));
  }
  if (tool.startsWith("mcp__")) {
    if (REPO.mcpNever && REPO.mcpNever.test(tool)) return MSG.mcpNever(tool);
    const override = process.env.CLAUDE_ALLOW_MCP_DB_WRITE === "1"; // set by Lucas when he starts the session; the agent cannot change it
    if (override) return null;
    if (REPO.mcpBlocked.test(tool)) return MSG.mcp(tool);
    if (REPO.mcpSql && REPO.mcpSql.test(tool) && sqlWrites(String(input.query ?? input.sql ?? input.statement ?? ""))) return MSG.sql(tool);
    return null;
  }
  const raw = input.file_path ?? input.notebook_path ?? input.path;
  const isRead = tool === "Read" || tool === "Grep" || tool === "Glob" || tool === "NotebookRead";
  const paths = [];
  if (raw) paths.push(String(raw));
  if (tool === "Grep" || tool === "Glob") {
    if (input.glob) paths.push(String(input.glob));
    if (input.pattern && tool === "Glob") paths.push(String(input.pattern));
  }
  for (const p of paths) {
    const resolved = realish(p, cwd);
    if (/(^|\/)proc\/[^/]+\/environ$/.test(norm(resolved)) || /(^|\/)proc\/[^/]+\/environ$/.test(norm(p))) return MSG.envDump;
    for (const cand of [p, resolved]) {
      if (isEnvPath(cand)) return isRead ? MSG.envRead(base(cand)) : MSG.envWrite(base(cand));
    }
    if (!isRead) {
      const projectDir = process.env.CLAUDE_PROJECT_DIR || cwd;
      const rel = norm(path.relative(realish(projectDir, cwd), resolved));
      if (isGuardPath(rel) || isGuardPath(norm(p))) return MSG.guard(norm(p));
      if (norm(resolved).split("/").includes(".git")) {
        return REPO.lang === "es" ? `no se edita el directorio .git (${norm(p)}). Usá git.` : `the .git directory is not edited by hand (${norm(p)}). Use git.`;
      }
    }
  }
  return null;
}

function main() {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    /* empty stdin */
  }
  let ev;
  try {
    ev = JSON.parse(raw);
  } catch {
    process.stderr.write(`${MSG.prefix}: ${MSG.parse}\n`);
    process.exit(2);
  }
  let why = null;
  try {
    why = decide(ev);
  } catch (e) {
    process.stderr.write(`${MSG.prefix}: ${MSG.parse} (${e instanceof Error ? e.message : e})\n`);
    process.exit(2);
  }
  if (why) {
    process.stderr.write(`${MSG.prefix}: ${why}\n`);
    process.exit(2);
  }
  process.exit(0);
}

main();
