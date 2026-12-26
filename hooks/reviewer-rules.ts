// The rules for the review skills' reviewers (pro:reviewer-* in Claude Code, pro_reviewer_* in Codex), who read the
// commits and run targeted tests only: no git commands other than reading ones, no `gh`, curl, package installs or
// downloads, and no file writes outside an allocated scratch folder, whether through Write/Edit or
// through the shell's own file commands. Code a reviewer runs, such as a test, `node -e` or a script fed to a shell
// on stdin, can still write anywhere: the reviewers' instructions cover that, not this guard.

import { existsSync, lstatSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import {
  absolutePath,
  type Command,
  expandHome,
  findActions,
  parseGit
} from "./shell.ts"

export const reviewerArea = (agentType: string | undefined) =>
  /^(?:pro:reviewer-|pro_reviewer_)(.+)$/.exec(agentType ?? "")?.[1]

// The files a Codex apply_patch changes: each file it adds, updates or deletes, and where it moves one to.
export function patchTargets(patch: string): string[] {
  const targets: string[] = []
  for (const line of patch.split("\n")) {
    const match =
      /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/.exec(
        line.trim()
      )
    if (match) {
      targets.push(match[1].trim())
    }
  }
  return targets
}

const READING_GIT = new Set([
  ...[
    "log",
    "show",
    "diff",
    "status",
    "grep",
    "blame",
    "annotate",
    "shortlog",
    "whatchanged",
    "range-diff"
  ],
  ...[
    "ls-files",
    "ls-tree",
    "cat-file",
    "rev-parse",
    "rev-list",
    "merge-base",
    "describe",
    "name-rev"
  ],
  ...[
    "for-each-ref",
    "show-ref",
    "diff-tree",
    "diff-index",
    "diff-files",
    "check-ignore",
    "check-attr"
  ],
  ...["var", "version", "help"]
])

// Whether a reviewer may run `git <sub> <args>`: reading commands, and the reading forms of a few others.
export function gitReads(sub: string, args: string[]): boolean {
  if (
    args.some(
      (a) =>
        (/^--out/.test(a) && !a.startsWith("--output-indicator-")) ||
        a === "--ext-diff" ||
        (sub === "grep" && /^(-O|--open-files-in-pager)/.test(a))
    )
  ) {
    return false
  }
  if (READING_GIT.has(sub)) {
    return true
  }
  const first = args.find((a) => !a.startsWith("-"))
  switch (sub) {
    case "stash":
      return first === "list" || first === "show"
    case "worktree":
      return first === "list"
    case "config":
      if (first === "get" || first === "list") {
        return true
      }
      return args.some((a) =>
        /^(--get|--get-all|--get-regexp|--list|-l)$/.test(a)
      )
    case "remote":
      return args.every((a) => a === "-v" || a === "--verbose")
    case "branch": {
      const changes = [
        "-d",
        "-D",
        "-m",
        "-M",
        "-c",
        "-C",
        "-f",
        "-u",
        "--delete",
        "--move",
        "--copy",
        "--force"
      ]
      const lists = [
        "--list",
        "-l",
        "--show-current",
        "-a",
        "-r",
        "--all",
        "--remotes",
        "--contains",
        "--merged"
      ]
      const flags = args.map((a) => a.split("=", 1)[0])
      if (
        flags.some(
          (f) =>
            changes.includes(f) ||
            f.startsWith("--set-upstream") ||
            f === "--edit-description"
        )
      ) {
        return false
      }
      return (
        args.length === 0 ||
        flags.some(
          (f) => lists.includes(f) || f === "--no-merged" || f === "--points-at"
        )
      )
    }
    default:
      return false
  }
}

// Package-manager subcommands that install or download packages. A subcommand written `pip install` names the
// subcommand's own subcommand too (`uv pip install`). Test runners that may fetch dependencies, such as `uv run`,
// `cargo test` and `go test`, stay allowed: they're how those repos run targeted tests.
const INSTALLS: Record<string, string[]> = {
  yarn: ["install", "add", "up", "upgrade", "remove", "dlx", "create", "init"],
  npm: ["i", "install", "ci", "add", "uninstall", "update", "create", "init"],
  pnpm: [
    "i",
    "install",
    "add",
    "remove",
    "up",
    "update",
    "dlx",
    "create",
    "init"
  ],
  bun: ["i", "install", "add", "remove", "update", "create", "init"],
  pip: ["install", "download", "uninstall"],
  pip3: ["install", "download", "uninstall"],
  uv: [
    "add",
    "remove",
    "sync",
    "pip install",
    "pip sync",
    "tool install",
    "tool run"
  ],
  pipx: ["install", "run", "inject", "upgrade"],
  poetry: ["add", "install", "remove", "update"],
  cargo: ["install", "add", "remove", "fetch"],
  go: ["install", "get", "mod download", "mod tidy"],
  gem: ["install", "update"],
  bundle: ["install", "add", "update"],
  composer: ["install", "require", "update"],
  brew: ["install", "reinstall", "upgrade"]
}
// Commands that download what they run whenever they run.
const DOWNLOADERS = new Set(["uvx"])
// Commands that run a package's binary and download the package when the repo hasn't installed it: `npx`, `pnpx`
// and `bunx` themselves, and the listed subcommands of the others.
const RUNNERS: Record<string, string[]> = {
  npx: [],
  pnpx: [],
  bunx: [],
  npm: ["exec", "x"],
  bun: ["x"]
}
// Package-manager options that take a separate value.
const PM_VALUED = [
  ...[
    "--cwd",
    "--dir",
    "--prefix",
    "-C",
    "-e",
    "--eval",
    "--directory",
    "--with",
    "--with-editable",
    "--with-requirements",
    "--project"
  ],
  ...["--index-url", "--extra-index-url", "-i", "--proxy"]
]

// Whether `name` is a binary in a node_modules/.bin folder at or above `dir`.
function localBin(dir: string, name: string): boolean {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, "node_modules", ".bin", name))) {
      return true
    }
    if (d === dirname(d)) {
      return false
    }
  }
}

// git settings that run other programs: config from the command line, and the environment variables that do the
// same.
const GIT_RUNS_PROGRAMS = /^(-c|--config-env|--exec-path)(=|$)/
const GIT_PROGRAM_VARS =
  /^GIT_(EXTERNAL_DIFF|EXEC_PATH|CONFIG\w*|SSH(_COMMAND)?|ASKPASS)$/

const STREAMS = ["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty"]

// The agent running the review creates __review_tmp__/<area>-XXXXXXXX before launch.
// A checkout can itself live in $TMPDIR. Check every component from __review_tmp__ down for links,
// including dangling ones. Only allow the root as a container for other files.
function inScratch(path: string, area: string, allowRoot = false): boolean {
  if (path.split("/").includes("..")) {
    return false
  }
  const match =
    /^(.*\/__review_tmp__)\/([a-z]+)-([a-zA-Z0-9]{8})(?:\/(.+))?$/.exec(path)
  if (!match || match[2] !== area) {
    return false
  }
  const [, parent, , suffix, tail] = match
  let at = join(parent, `${area}-${suffix}`)
  try {
    if (!lstatSync(parent).isDirectory() || !lstatSync(at).isDirectory()) {
      return false
    }
    if (!tail) {
      return allowRoot
    }
    for (const part of tail.split("/")) {
      at = join(at, part)
      const entry = lstatSync(at, { throwIfNoEntry: false })
      if (entry?.isSymbolicLink() || (entry?.isFile() && entry.nlink > 1)) {
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

// The value of `-t dir`, `-tdir` or `--target-directory=dir` in `args`.
function targetDirectory(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === "-t" || a === "--target-directory") {
      return args[i + 1]
    }
    if (a.startsWith("--target-directory=")) {
      return a.slice("--target-directory=".length)
    }
    if (/^-t./.test(a)) {
      return a.slice(2)
    }
  }
  return undefined
}

// The files a file command changes: every path for rm, touch, mkdir, chmod and sed -i; the destination of cp
// and install; every path for mv, since a move removes its source too; tee's files; dd's `of=`; the folder `patch`
// runs in, since its diff names the files; where `find -delete` starts.
function changedPaths(words: string[]): string[] {
  const name = basename(words[0] ?? "")
  const paths = words.slice(1).filter((w) => w !== "" && !w.startsWith("-"))
  const target = targetDirectory(words.slice(1))
  switch (name) {
    case "rm":
    case "rmdir":
    case "unlink":
    case "shred":
    case "touch":
    case "mkdir":
    case "mv":
    case "tee":
    case "truncate":
      return paths
    case "dd":
      return paths.filter((w) => w.startsWith("of=")).map((w) => w.slice(3))
    case "patch":
      return words.includes("--dry-run") ? [] : [".", ...paths]
    case "find": {
      const find = findActions(words)
      return find ? [...(find.deletes ? find.starts : []), ...find.writes] : []
    }
    case "chmod": {
      // The mode can itself start with a dash (-x). --reference replaces it.
      const args = words.slice(1)
      const mode = args.findIndex(
        (a) =>
          !a.startsWith("-") ||
          /^-[rwxXstugo0-7]/.test(a) ||
          a.startsWith("--reference=")
      )
      if (mode < 0) {
        return []
      }
      const end = args.indexOf("--")
      return args
        .slice(mode + 1)
        .filter(
          (a, i) => (end >= 0 && mode + 1 + i > end) || !a.startsWith("-")
        )
    }
    case "chown":
      return paths.slice(1)
    case "cp":
    case "install":
    case "rsync":
      return target === undefined ? paths.slice(-1) : [target]
    case "sed":
    case "perl":
      return inPlaceFiles(name, words.slice(1))
    default:
      return []
  }
}

// Without a script option the first positional argument is the script.
// Perl takes code after -E, while sed uses -E to enable extended regexes.
function inPlaceFiles(program: "sed" | "perl", args: string[]): string[] {
  if (!args.some((a) => /^-[A-Za-z]*i/.test(a) || a.startsWith("--in-place"))) {
    return []
  }
  const files: string[] = []
  const scriptOption =
    program === "perl" ? /^-[^ieE-]*[eE](.*)$/s : /^-[^ief-]*[ef](.*)$/s
  let scripted = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    // A short option can consume the rest of its word (-ne'...', -fpath).
    // After -i the suffix instead names a backup extension.
    const script = scriptOption.exec(a)
    if (script || a === "--expression" || a === "--file") {
      scripted = true
      if (!script?.[1]) {
        i++
      }
    } else if (a.startsWith("--expression=") || a.startsWith("--file=")) {
      scripted = true
    } else if (a !== "" && !a.startsWith("-") && !/^[\d&]*[<>]/.test(a)) {
      files.push(a)
    }
  }
  return scripted ? files : files.slice(1)
}

// Why `words` installs or downloads packages, if it does. `python -m pip ...`, `uv run ...` and `poetry run ...` are
// read as the command they run, and `pip3.12` as `pip`.
// The module `python <args>` runs and its arguments, if it runs one with `-m`. Options cluster as Python reads them:
// `-mpip`, `-Im pip` and `-X dev -m pip` all run pip. `-c` and a script run no module.
function pythonModule(args: string[]): string[] | undefined {
  for (let i = 0; i < args.length; i++) {
    const w = args[i]
    if (!w.startsWith("-") || w === "-" || w === "--") {
      return undefined
    }
    if (w.startsWith("--")) {
      continue
    }
    for (let j = 1; j < w.length; j++) {
      if (w[j] === "c") {
        return undefined
      }
      if ("mWX".includes(w[j])) {
        const value = w.slice(j + 1) || args[++i]
        if (w[j] === "m") {
          return value === undefined ? undefined : [value, ...args.slice(i + 1)]
        }
        break
      }
    }
  }
  return undefined
}

function installs(words: string[], here: string): string | undefined {
  const base = basename(words[0] ?? "")
  const name = /^pip[\d.]*$/.test(base) ? "pip" : base
  const rest = words.slice(1)
  const at = rest.findIndex(
    (w, i) =>
      !w.startsWith("-") && (i === 0 || !PM_VALUED.includes(rest[i - 1]))
  )
  const first = at < 0 ? undefined : rest[at]
  if (/^python[\d.]*$/.test(name)) {
    const module = pythonModule(rest)
    return module ? installs(module, here) : undefined
  }
  if ((name === "uv" || name === "poetry") && first === "run") {
    const run = rest.slice(at + 1)
    const start = run.findIndex(
      (w, i) =>
        !w.startsWith("-") && (i === 0 || !PM_VALUED.includes(run[i - 1]))
    )
    const options = start < 0 ? run : run.slice(0, start)
    const withPackage = options.find((w) =>
      /^--with(-editable|-requirements)?(=|$)/.test(w)
    )
    if (withPackage) {
      return `\`${name} run ${withPackage.split("=")[0]}\` installs packages`
    }
    const inner = start < 0 ? undefined : installs(run.slice(start), here)
    if (inner) {
      return inner
    }
  }
  if (Object.hasOwn(INSTALLS, name)) {
    // A bare `yarn` installs; `yarn --version` doesn't.
    const bareYarn =
      first === undefined &&
      name === "yarn" &&
      !rest.some((w) => /^(-v|--version|-h|--help)$/.test(w))
    const second = rest.slice(at + 1).find((w) => !w.startsWith("-"))
    const sub = INSTALLS[name].find(
      (s) => s === first || s === `${first} ${second}`
    )
    if (bareYarn || (first !== undefined && sub !== undefined)) {
      return `\`${[name, sub].filter(Boolean).join(" ")}\` installs or downloads packages`
    }
  }
  if (DOWNLOADERS.has(name)) {
    return `\`${name}\` downloads what it runs`
  }
  if (Object.hasOwn(RUNNERS, name)) {
    const subs = RUNNERS[name]
    const args = subs.length ? rest.slice(at + 1) : rest
    if (!subs.length || (first !== undefined && subs.includes(first))) {
      const pkg = args.find((w) => !w.startsWith("-"))
      if (
        args.some((w) => /^(-p|--package)(=|$)/.test(w)) ||
        pkg === undefined ||
        !localBin(here, pkg)
      ) {
        return `\`${[name, ...(subs.length ? [first] : []), pkg].filter(Boolean).join(" ")}\` runs a package the repo hasn't installed, which downloads it`
      }
    }
  }
  return undefined
}

// What a reviewer may not do in `cmd`, if anything.
function forbidden(
  { words, env, scriptExported, here, outputs }: Command,
  area: string
): string | undefined {
  const name = basename(words[0] ?? "")
  if (name === "gh" || name === "curl" || name === "wget") {
    return `\`${name}\` reaches the network`
  }
  // A hard link can share a tracked file's contents even when its path is in scratch.
  if (
    name === "ln" ||
    name === "link" ||
    // In -tDIR the rest of the word is a directory, not more flags.
    (name === "cp" &&
      words.some((w) => /^-[^t-]*l/.test(w) || w === "--link")) ||
    (name === "rsync" && words.some((w) => /^--link-dest(=|$)/.test(w)))
  ) {
    return "Copy the fixture into scratch without linking it."
  }
  const install = installs(words, here)
  if (install) {
    return install
  }
  const git = parseGit(words)
  if (
    git &&
    (git.options.some((o) => GIT_RUNS_PROGRAMS.test(o)) ||
      [...env, ...scriptExported].some((v) => GIT_PROGRAM_VARS.test(v)))
  ) {
    return "git config from the command line can run other programs. Use git's own flags, such as `--no-pager`"
  }
  if (git && !gitReads(git.sub, git.args)) {
    return `\`git ${git.sub}\` isn't a reading command`
  }
  const blocked = (path: string) =>
    `\`${name}\` would change ${path}, outside the scratch folder`
  for (const output of outputs) {
    if (!STREAMS.includes(output) && !inScratch(output, area)) {
      return blocked(output)
    }
  }
  for (const target of changedPaths(words)) {
    const path = absolutePath(here, expandHome(target))
    if ((name === "tee" || name === "dd") && STREAMS.includes(path)) {
      continue
    }
    const container = name === "cp" || (name === "patch" && target === ".")
    if (!inScratch(path, area, container)) {
      return blocked(path)
    }
    // A copy into a directory writes an implicit destination, which can itself be a link.
    if (
      name === "cp" &&
      lstatSync(path, { throwIfNoEntry: false })?.isDirectory()
    ) {
      for (const source of words.slice(1)) {
        const file = join(path, basename(source))
        if (!inScratch(file, area)) {
          return blocked(file)
        }
      }
    }
  }
  return undefined
}

const REVIEWER_RULE =
  "Reviewers read the commits and run targeted tests; they don't change the repo, install or go online. Read " +
  "other versions with `git show <sha>:<file>`, and put scratch files under the brief's allocated scratch " +
  "folder."

// Why a reviewer may not run `cmd`, if it may not.
export function reviewerBlocks(cmd: Command, area: string): string | undefined {
  const why = forbidden(cmd, area)
  return why && `${why}. ${REVIEWER_RULE}`
}

// Why a reviewer may not write `filePath`, if it may not.
export function reviewerWriteBlocks(
  filePath: string,
  area: string
): string | undefined {
  return inScratch(filePath, area)
    ? undefined
    : `writing ${filePath} is outside the reviewers' scratch folder. ${REVIEWER_RULE}`
}
