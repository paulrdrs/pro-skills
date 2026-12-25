// Reads shell commands the way the guard's rules need: which commands a script runs, with what environment, where.
// It follows `&&`, `;`, pipes, subshells, `{ }`, `if`, `$(...)`, backticks, heredocs, `bash -c`, `eval`, wrappers
// such as `env`, `sudo` and `xargs`, and `find -exec`, but not script files, stdin or aliases.

import { homedir } from "node:os"
import { basename, isAbsolute, join, resolve } from "node:path"

// git options that take a separate value.
const GIT_VALUE_OPTS = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
  "--config-env"
])
// Words that run the command after them, each with its options that take a separate value.
const WRAPPERS: Record<string, string[]> = {
  command: [],
  builtin: [],
  nohup: [],
  setsid: [],
  "{": [],
  "!": [],
  exec: ["-a"],
  time: ["-f", "-o"],
  env: ["-u", "--unset", "-C", "--chdir", "-S", "--split-string", "-P"],
  timeout: ["-s", "--signal", "-k", "--kill-after"],
  nice: ["-n", "--adjustment"],
  ionice: ["-c", "--class", "-n", "--classdata", "-p", "-P", "-u"],
  stdbuf: ["-i", "-o", "-e", "--input", "--output", "--error"],
  sudo: [
    ...["-u", "--user", "-g", "--group", "-h", "--host", "-p", "--prompt"],
    ...["-C", "--close-from", "-D", "--chdir", "-r", "--role", "-t", "--type"],
    ...["-U", "--other-user", "-T", "--command-timeout"]
  ],
  doas: ["-u", "-C"],
  xargs: [
    ...["-I", "-L", "-n", "-P", "-s", "-d", "-E", "-a"],
    ...["--max-lines", "--max-args", "--max-procs", "--max-chars"],
    ...["--delimiter", "--eof", "--arg-file"]
  ]
}
// The wrapper options that set the directory the command runs in.
const CHDIR: Record<string, string[]> = {
  env: ["-C", "--chdir"],
  sudo: ["-D", "--chdir"]
}
// How many `bash -c` or `eval` levels the walk follows. A deeper script is blocked, since its commands go unchecked.
const MAX_NESTING = 5
const TOO_DEEP = `the command nests \`bash -c\`, \`eval\` or \`find -exec\` more than ${MAX_NESTING} levels deep, too deep to check. Run the inner command directly.`
// The escapes `$'...'` turns into control characters. Any other escaped character stands for itself.
const ANSI_C_ESCAPES: Record<string, string> = {
  a: "\x07",
  b: "\b",
  e: "\x1b",
  E: "\x1b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v"
}
// Reads ANSI-C quoting, `$'...'`, from just after `$'`: the text bash makes of it, and the index after its closing
// quote. Escapes as bash reads them: `\n`-style letters, `\\`, `\'`, `\"`, `\?`, `\xHH`, octal `\NNN`, `\uHHHH`,
// `\UHHHHHHHH` and `\cX`. Bytes from `\x` and octal escapes are decoded as UTF-8.
function ansiC(src: string, from: number): { text: string; end: number } {
  const bytes: number[] = []
  const add = (s: string) => bytes.push(...Buffer.from(s, "utf8"))
  let i = from
  while (i < src.length && src[i] !== "'") {
    if (src[i] !== "\\" || i + 1 >= src.length) {
      add(src[i++])
      continue
    }
    const e = src[i + 1]
    const rest = src.slice(i + 2)
    const hex = (max: number) =>
      new RegExp(`^[0-9a-fA-F]{1,${max}}`).exec(rest)?.[0]
    const octal = /^[0-7]{1,3}/.exec(src.slice(i + 1))?.[0]
    if (e === "x" && hex(2)) {
      const digits = hex(2) as string
      bytes.push(Number.parseInt(digits, 16))
      i += 2 + digits.length
    } else if ((e === "u" || e === "U") && hex(e === "u" ? 4 : 8)) {
      const digits = hex(e === "u" ? 4 : 8) as string
      const code = Number.parseInt(digits, 16)
      add(code <= 0x10ffff ? String.fromCodePoint(code) : "")
      i += 2 + digits.length
    } else if (octal) {
      bytes.push(Number.parseInt(octal, 8) & 0xff)
      i += 1 + octal.length
    } else if (e === "c" && i + 2 < src.length) {
      bytes.push(src.charCodeAt(i + 2) & 0x1f)
      i += 3
    } else {
      // Bash keeps the backslash of an escape it doesn't know, such as `\q` or a bare `\x`.
      add(ANSI_C_ESCAPES[e] ?? (`\\'"?`.includes(e) ? e : `\\${e}`))
      i += 2
    }
  }
  if (i >= src.length) {
    throw new Error("unclosed $'")
  }
  return { text: Buffer.from(bytes).toString("utf8"), end: i + 1 }
}

const KEYWORDS = new Set(["if", "then", "else", "elif", "do", "while", "until"])
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"])

// Splits a shell script into simple commands, each a list of words with quotes and escapes resolved. Commands inside
// `$(...)` and backticks come before the command holding them; heredoc bodies and comments are skipped. Redirections
// stay in their command as words. Throws on an unclosed quote or substitution.
export function parseCommands(src: string): string[][] {
  return lex(src, 0, false).commands.flatMap((event) =>
    Array.isArray(event)
      ? [event.map((token) => (typeof token === "string" ? token : token.op))]
      : []
  )
}

// Only unquoted operators are tokens. Keep shell boundaries even when the
// caller only needs to inspect a flat sequence of commands.
type Token = string | { op: string; hasFd: boolean }
type ShellEvent = Token[] | "enter" | "leave"

function lex(
  src: string,
  start: number,
  inSubstitution: boolean
): { commands: ShellEvent[]; end: number } {
  const commands: ShellEvent[] = []
  let cmd: Token[] = []
  let nested: ShellEvent[] = []
  let word = ""
  let inWord = false
  let depth = 0
  const heredocs: { delimiter: string; stripTabs: boolean }[] = []
  let nextIsDelimiter: { stripTabs: boolean } | undefined

  const flushWord = () => {
    if (!inWord) {
      return
    }
    if (nextIsDelimiter) {
      heredocs.push({ delimiter: word, ...nextIsDelimiter })
    }
    nextIsDelimiter = undefined
    cmd.push(word)
    word = ""
    inWord = false
  }
  const endCommand = () => {
    flushWord()
    commands.push(...nested)
    if (cmd.length) {
      commands.push(cmd)
    }
    cmd = []
    nested = []
  }
  const skipHeredocBodies = (i: number) => {
    for (const { delimiter, stripTabs } of heredocs) {
      while (i < src.length) {
        const nl = src.indexOf("\n", i) < 0 ? src.length : src.indexOf("\n", i)
        const line = stripTabs
          ? src.slice(i, nl).replace(/^\t+/, "")
          : src.slice(i, nl)
        i = nl + 1
        if (line === delimiter) {
          break
        }
      }
    }
    heredocs.length = 0
    return i
  }
  // `from` is just after `$(`; returns the index after its `)`.
  const substitution = (from: number) => {
    const inner = lex(src, from, true)
    nested.push("enter", ...inner.commands, "leave")
    word += "$(...)"
    inWord = true
    return inner.end
  }
  // `from` is just after the opening backtick; returns the index after the closing one.
  const backtick = (from: number) => {
    let body = ""
    let i = from
    while (i < src.length && src[i] !== "`") {
      if (
        src[i] === "\\" &&
        i + 1 < src.length &&
        "`\\$".includes(src[i + 1])
      ) {
        body += src[i + 1]
        i += 2
      } else {
        body += src[i++]
      }
    }
    if (i >= src.length) {
      throw new Error("unclosed `")
    }
    nested.push("enter", ...lex(body, 0, false).commands, "leave")
    word += "`...`"
    inWord = true
    return i + 1
  }

  let i = start
  while (i < src.length) {
    const c = src[i]
    if (c === " " || c === "\t" || c === "\r") {
      flushWord()
      i++
    } else if (c === "$" && src[i + 1] === "'") {
      const quoted = ansiC(src, i + 2)
      word += quoted.text
      inWord = true
      i = quoted.end
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1)
      if (end < 0) {
        throw new Error("unclosed '")
      }
      word += src.slice(i + 1, end)
      inWord = true
      i = end + 1
    } else if (c === '"') {
      i++
      while (i < src.length && src[i] !== '"') {
        if (
          src[i] === "\\" &&
          i + 1 < src.length &&
          '"\\$`\n'.includes(src[i + 1])
        ) {
          word += src[i + 1]
          i += 2
        } else if (src[i] === "$" && src[i + 1] === "(") {
          i = substitution(i + 2)
        } else if (src[i] === "`") {
          i = backtick(i + 1)
        } else {
          word += src[i++]
        }
      }
      if (i >= src.length) {
        throw new Error('unclosed "')
      }
      inWord = true
      i++
    } else if (c === "\\") {
      if (i + 1 < src.length && src[i + 1] !== "\n") {
        word += src[i + 1]
        inWord = true
      }
      i += 2
    } else if (c === "$" && src[i + 1] === "(") {
      i = substitution(i + 2)
    } else if (c === "`") {
      i = backtick(i + 1)
    } else if (c === "#" && !inWord) {
      while (i < src.length && src[i] !== "\n") {
        i++
      }
    } else if (c === "\n") {
      endCommand()
      i = skipHeredocBodies(i + 1)
    } else if (c === ";" || (c === "&" && src[i + 1] !== ">") || c === "|") {
      endCommand()
      i++
    } else if (c === "(") {
      endCommand()
      commands.push("enter")
      depth++
      i++
    } else if (c === ")") {
      endCommand()
      i++
      if (inSubstitution && depth === 0) {
        return { commands, end: i }
      }
      if (depth > 0) {
        commands.push("leave")
        depth--
      }
    } else if (c === "<" || c === ">" || c === "&") {
      // In "cmd 2>log" the adjacent 2 is a descriptor, not an argument.
      const hasFd =
        c !== "&" &&
        /^\d+$/.test(word) &&
        src.slice(i - word.length, i) === word
      flushWord()
      let op = ""
      while (i < src.length && "<>&".includes(src[i])) {
        op += src[i++]
      }
      if (op === ">" && src[i] === "|") {
        op += src[i++]
      }
      if (op === "<<") {
        nextIsDelimiter = { stripTabs: src[i] === "-" }
        if (src[i] === "-") {
          i++
        }
      }
      cmd.push({ op, hasFd })
    } else {
      word += c
      inWord = true
      i++
    }
  }
  if (inSubstitution) {
    throw new Error("unclosed $(")
  }
  endCommand()
  return { commands, end: i }
}

export const isAssignment = (tok: string) =>
  /^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)
export const nameOf = (assignment: string) => assignment.split("=", 1)[0]
export const expandHome = (p: string) =>
  p === "~" || p.startsWith("~/") ? homedir() + p.slice(1) : p

// Keep parent components visible to the write guard. Resolving link/.. lexically
// can hide a symlink the filesystem would follow before stepping up.
export function absolutePath(cwd: string, path: string): string {
  const full = isAbsolute(path) ? path : `${cwd}/${path}`
  return full.split("/").includes("..") ? full : resolve(full)
}

// The variables a command sets for itself, its words after any wrappers and keywords, the directory a wrapper runs
// it in (`env -C dir`), and whether `xargs` adds arguments from stdin.
export function unwrap(input: string[]): {
  env: Set<string>
  words: string[]
  dir?: string
  stdinArgs: boolean
} {
  let seg = input
  const env = new Set<string>()
  let dir: string | undefined
  let stdinArgs = false
  let i = 0
  for (;;) {
    while (i < seg.length && isAssignment(seg[i])) {
      env.add(nameOf(seg[i++]))
    }
    if (i >= seg.length) {
      break
    }
    if (KEYWORDS.has(seg[i])) {
      i++
    } else if (Object.hasOwn(WRAPPERS, seg[i])) {
      const wrapper = seg[i++]
      const valued = WRAPPERS[wrapper]
      const chdir = CHDIR[wrapper] ?? []
      // A lone `-` is `env -i`; for the other wrappers it's an argument.
      while (
        i < seg.length &&
        seg[i].startsWith("-") &&
        (seg[i] !== "-" || wrapper === "env")
      ) {
        const opt = seg[i++]
        if (opt === "--") {
          break
        }
        const [name, attached] = opt.startsWith("--")
          ? [
              opt.split("=", 1)[0],
              opt.includes("=") ? opt.slice(opt.indexOf("=") + 1) : undefined
            ]
          : wrapper === "env"
            ? envOption(opt)
            : [opt, undefined]
        const value =
          attached ??
          (valued.includes(name) && i < seg.length ? seg[i++] : undefined)
        // `env -S 'cmd args'` splits its value into the command and arguments it runs.
        if (
          value !== undefined &&
          wrapper === "env" &&
          (name === "-S" || name === "--split-string")
        ) {
          seg = [...seg.slice(0, i), ...splitString(value), ...seg.slice(i)]
        }
        if (value !== undefined && chdir.includes(name)) {
          dir =
            dir === undefined || isAbsolute(expandHome(value))
              ? value
              : `${dir}/${value}`
        }
      }
      if (wrapper === "timeout") {
        i++ // the duration
      }
      if (wrapper === "xargs") {
        stdinArgs = true
      }
    } else {
      break
    }
  }
  return { env, words: seg.slice(i), dir, stdinArgs }
}

// Reads a short-option cluster of `env`, such as `-iS`: the first option in it that takes a value, with the rest of
// the cluster as that value (or undefined, when the value is the next word). `-uSHELL` is `-u` with the value `SHELL`.
function envOption(opt: string): [string, string | undefined] {
  const at = opt.slice(1).search(/[uCSP]/) + 1
  return at > 0
    ? [`-${opt[at]}`, opt.slice(at + 1) || undefined]
    : [opt, undefined]
}

// The words `env -S` splits `value` into: shell-style words, or plain whitespace splitting if that fails.
function splitString(value: string): string[] {
  try {
    return parseCommands(value).flat()
  } catch {
    return value.split(/\s+/).filter(Boolean)
  }
}

// What `find <args>` does besides reading: the folders it starts from, whether it deletes what it finds, the files
// its -fprint, -fprint0, -fprintf and -fls actions write, and the commands its -exec, -execdir, -ok and -okdir
// actions run, with `{}` standing for the starting folders.
export function findActions(words: string[]):
  | {
      starts: string[]
      deletes: boolean
      writes: string[]
      runs: string[][]
    }
  | undefined {
  if (!words.length || basename(words[0]) !== "find") {
    return undefined
  }
  let i = 1
  while (i < words.length && /^-([HLP]|O\d*|D)$/.test(words[i])) {
    i += words[i] === "-D" ? 2 : 1
  }
  const starts: string[] = []
  while (i < words.length && !/^[-(!]/.test(words[i])) {
    starts.push(words[i++])
  }
  const found = starts.length ? starts : ["."]
  let deletes = false
  const writes: string[] = []
  const runs: string[][] = []
  for (; i < words.length; i++) {
    if (words[i] === "-delete") {
      deletes = true
    } else if (
      /^-(fprint0?|fprintf|fls)$/.test(words[i]) &&
      i + 1 < words.length
    ) {
      writes.push(words[++i])
    } else if (/^-(exec|execdir|ok|okdir)$/.test(words[i])) {
      const run: string[] = []
      for (i++; i < words.length && words[i] !== ";" && words[i] !== "+"; i++) {
        run.push(...(words[i] === "{}" ? found : [words[i]]))
      }
      runs.push(run)
    }
  }
  return { starts: found, deletes, writes, runs }
}

// The script a `bash -c '...'` or `eval ...` runs.
export function innerScript(words: string[]): string | undefined {
  if (!words.length) {
    return undefined
  }
  if (words[0] === "eval") {
    return words.slice(1).join(" ")
  }
  if (!SHELLS.has(basename(words[0]))) {
    return undefined
  }
  let dashC = false
  for (let i = 1; i < words.length; i++) {
    const w = words[i]
    if (w === "-o" || w === "+o" || w === "-O" || w === "+O") {
      i++
    } else if (/^-[A-Za-z]+$/.test(w)) {
      dashC ||= w.includes("c")
    } else if (!w.startsWith("--")) {
      return dashC ? w : undefined
    }
  }
  return undefined
}

export type GitCommand = {
  // The options before the subcommand, as written.
  options: string[]
  config: Set<string>
  dir?: string
  sub: string
  args: string[]
}

export function parseGit(words: string[]): GitCommand | undefined {
  if (!words.length || basename(words[0]) !== "git") {
    return undefined
  }
  let i = 1
  const config = new Set<string>()
  let dir: string | undefined
  while (i < words.length && words[i].startsWith("-")) {
    const opt = words[i]
    if (opt.startsWith("--config-env=")) {
      config.add(nameOf(opt.slice("--config-env=".length)).toLowerCase())
    }
    if (GIT_VALUE_OPTS.has(opt) && i + 1 < words.length) {
      if (opt === "-C") {
        const value = words[i + 1]
        dir =
          dir === undefined || isAbsolute(expandHome(value))
            ? value
            : join(dir, value)
      }
      if (opt === "-c" || opt === "--config-env") {
        config.add(nameOf(words[i + 1]).toLowerCase())
      }
      i += 2
    } else {
      i++
    }
  }
  if (i >= words.length) {
    return undefined
  }
  return {
    options: words.slice(1, i),
    config,
    dir,
    sub: words[i],
    args: words.slice(i + 1)
  }
}

// A command as it runs: its words after assignments, wrappers and keywords; the variables set for it alone
// (`X=1 git ...`) and those exported to it; its working directory.
export type Command = {
  outputs: string[]
  words: string[]
  env: Set<string>
  exported: Set<string>
  // The variables the script itself exported or passed into `bash -c`, unlike those the session started with.
  scriptExported: Set<string>
  here: string
}

type Visit = (cmd: Command) => string | undefined

// Calls `visit` on each command `script` runs, in order, following `cd` and `export` and going into `bash -c` and
// `eval`, and returns the first reason `visit` gives. A script it can't parse visits nothing.
export function walk(
  script: string,
  cwd: string,
  exported: Set<string>,
  visit: Visit
): string | undefined {
  return walkIn(
    script,
    {
      here: cwd,
      exported: new Set(exported),
      scriptExported: new Set(),
      allExport: false
    },
    visit,
    0
  )
}

type Context = {
  here: string
  exported: Set<string>
  scriptExported: Set<string>
  // After `set -a`, every assignment is exported.
  allExport: boolean
}

// Whether `seg` exports the names it lists: `export`, `declare -x`, `typeset -x`.
const exports = (seg: string[]) =>
  seg[0] === "export" ||
  ((seg[0] === "declare" || seg[0] === "typeset") &&
    seg.slice(1).some((w) => /^-[A-Za-z]*x/.test(w)))

// The `set -a` state after `set <args>`: on with -a or -o allexport, off with +a or +o allexport.
function allExportAfter(args: string[], now: boolean): boolean {
  let on = now
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if ((a === "-o" || a === "+o") && args[i + 1] === "allexport") {
      on = a === "-o"
      i++
    } else if (/^[-+][A-Za-z]*a/.test(a) && !a.startsWith("--")) {
      on = a.startsWith("-")
    }
  }
  return on
}

// `word` quoted for the shell, so a command can be walked again as a script.
const shellQuote = (word: string) => `'${word.replaceAll("'", "'\\''")}'`

function walkIn(
  script: string,
  ctx: Context,
  visit: Visit,
  depth: number
): string | undefined {
  let commands: ShellEvent[]
  try {
    commands = lex(script, 0, false).commands
  } catch {
    return undefined
  }
  const parents: Context[] = []
  for (const event of commands) {
    if (event === "enter") {
      parents.push(ctx)
      ctx = {
        here: ctx.here,
        exported: new Set(ctx.exported),
        scriptExported: new Set(ctx.scriptExported),
        allExport: ctx.allExport
      }
      continue
    }
    if (event === "leave") {
      ctx = parents.pop() ?? ctx
      continue
    }

    // Redirections belong to the outer shell, even on builtins and bash -c.
    const seg: string[] = []
    const outputs: string[] = []
    for (let i = 0; i < event.length; i++) {
      const token = event[i]
      if (typeof token === "string") {
        seg.push(token)
        continue
      }
      if (token.hasFd) {
        seg.pop()
      }
      const target = event[i + 1]
      if (typeof target !== "string") {
        continue
      }
      i++
      if (
        [">", ">>", ">|", "&>", "&>>", "<>"].includes(token.op) ||
        (token.op === ">&" && !/^(?:\d+|-)$/.test(target))
      ) {
        outputs.push(target)
      }
    }
    const unwrapped = unwrap(seg)
    const { env, dir } = unwrapped
    const here =
      dir === undefined ? ctx.here : absolutePath(ctx.here, expandHome(dir))
    // xargs adds arguments from stdin, which the walk can't see. `.` stands in for them, so a file command counts
    // as changing the folder it runs in.
    const words =
      unwrapped.stdinArgs && unwrapped.words.length
        ? [...unwrapped.words, "."]
        : unwrapped.words
    const inner = innerScript(words)
    // Builtins are read after wrappers and keywords too: `command export X`, `then cd dir`, `{ set -a; }`.
    const run = unwrapped.words
    const builtin = run[0] === "export" || run[0] === "cd"
    if (outputs.length || (!builtin && inner === undefined)) {
      // The shell opens redirections in its own folder, before a wrapper changes it.
      const reason = visit({
        words,
        outputs: outputs.map((o) => absolutePath(ctx.here, expandHome(o))),
        env,
        exported: ctx.exported,
        scriptExported: ctx.scriptExported,
        here
      })
      if (reason) {
        return reason
      }
      // Each command find runs is walked like a script of its own, so wrappers and `bash -c` in it are followed.
      for (const run of findActions(words)?.runs ?? []) {
        if (depth >= MAX_NESTING) {
          return TOO_DEEP
        }
        const reason = walkIn(
          run.map(shellQuote).join(" "),
          {
            here,
            exported: new Set([...ctx.exported, ...env]),
            scriptExported: new Set([...ctx.scriptExported, ...env]),
            allExport: false
          },
          visit,
          depth + 1
        )
        if (reason) {
          return reason
        }
      }
    }
    // After `set -a`, a command that only assigns exports what it assigns.
    if (exports(run) || (ctx.allExport && run.length === 0)) {
      const names = exports(run)
        ? run
            .slice(1)
            .filter(
              (t) => isAssignment(t) || /^[A-Za-z_][A-Za-z0-9_]*$/.test(t)
            )
            .map(nameOf)
        : [...env]
      for (const name of names) {
        ctx.exported.add(name)
        ctx.scriptExported.add(name)
      }
    } else if (run[0] === "set") {
      ctx.allExport = allExportAfter(run.slice(1), ctx.allExport)
    } else if (run[0] === "cd" && run.length > 1) {
      ctx.here = absolutePath(ctx.here, expandHome(run[1]))
    } else if (inner !== undefined) {
      if (depth >= MAX_NESTING) {
        return TOO_DEEP
      }
      const reason = walkIn(
        inner,
        {
          here,
          exported: new Set([...ctx.exported, ...env]),
          scriptExported: new Set([...ctx.scriptExported, ...env]),
          allExport: false
        },
        visit,
        depth + 1
      )
      if (reason) {
        return reason
      }
    }
  }
  return undefined
}
