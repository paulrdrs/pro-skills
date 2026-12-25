// The git rules, for git commands in any repo:
// - git commands that would open an editor, which hangs the session: `rebase -i` without GIT_SEQUENCE_EDITOR, and
//   `commit` without a message, `rebase --continue`, `revert`, `tag -a`, `notes add`, `merge --continue`, ... without
//   GIT_EDITOR.
// - `git add` while the repo has an untracked `__review_tmp__` folder: reviewers' scratch gets committed.

import { spawnSync } from "node:child_process"
import { join, resolve } from "node:path"

import { type Command, expandHome, parseGit } from "./shell.ts"

type EditorVar = "GIT_EDITOR" | "GIT_SEQUENCE_EDITOR"
const EDITOR_CONFIG: Record<EditorVar, string> = {
  GIT_EDITOR: "core.editor",
  GIT_SEQUENCE_EDITOR: "sequence.editor"
}

// The options in `args`, up to `--`, as names: "--message", or "-a", "-m" for "-am". A short option in `valued` ends
// its cluster and, when last, takes the next argument as its value; one in `optional` takes only an attached value.
function options(
  args: string[],
  valued = "",
  optional = "",
  valuedLong: string[] = []
): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === "--") {
      break
    }
    if (a.startsWith("--")) {
      const name = a.split("=", 1)[0]
      out.push(name)
      if (!a.includes("=") && valuedLong.includes(name)) {
        i++
      }
    } else if (a.length > 1 && a.startsWith("-")) {
      for (let j = 1; j < a.length; j++) {
        out.push(`-${a[j]}`)
        if (optional.includes(a[j])) {
          break
        }
        if (valued.includes(a[j])) {
          if (j === a.length - 1) {
            i++
          }
          break
        }
      }
    }
  }
  return out
}

const optionValue = (args: string[], long: string) => {
  const at = args.findIndex((a) => a === long || a.startsWith(`${long}=`))
  if (at < 0) {
    return undefined
  }
  return args[at] === long
    ? (args[at + 1] ?? "")
    : args[at].slice(long.length + 1)
}

// The editors `git <sub> <args>` may open: GIT_EDITOR for a message, GIT_SEQUENCE_EDITOR for a rebase's todo list.
export function editorsFor(sub: string, args: string[]): EditorVar[] {
  const any = (opts: string[], names: string[]) =>
    names.some((n) => opts.includes(n))
  switch (sub) {
    case "commit": {
      const valuedLong = [
        "--message",
        "--file",
        "--reuse-message",
        "--reedit-message",
        "--fixup",
        "--squash"
      ]
      const o = options(args, "mFCct", "Su", [
        ...valuedLong,
        "--template",
        "--author",
        "--date",
        "--cleanup"
      ])
      const fixup = optionValue(args, "--fixup")
      const edit =
        any(o, ["-e", "--edit", "-c", "--reedit-message"]) ||
        /^(amend|reword):/.test(fixup ?? "")
      const message = any(o, [
        "-m",
        "-F",
        "-C",
        "-c",
        "--message",
        "--file",
        "--reuse-message",
        "--no-edit"
      ])
      return edit || !(message || fixup !== undefined) ? ["GIT_EDITOR"] : []
    }
    case "rebase": {
      const o = options(args, "xsXC", "S", [
        "--onto",
        "--exec",
        "--strategy",
        "--strategy-option",
        "--whitespace"
      ])
      if (any(o, ["--abort", "--quit", "--skip", "--show-current-patch"])) {
        return []
      }
      if (any(o, ["-i", "--interactive", "--edit-todo"])) {
        return ["GIT_SEQUENCE_EDITOR", "GIT_EDITOR"]
      }
      return any(o, ["--continue", "--autosquash"]) ? ["GIT_EDITOR"] : []
    }
    case "cherry-pick": {
      const o = options(args, "mX", "S", [
        "--mainline",
        "--strategy",
        "--strategy-option"
      ])
      if (any(o, ["--abort", "--quit", "--skip"])) {
        return []
      }
      return any(o, ["--continue", "-e", "--edit"]) ? ["GIT_EDITOR"] : []
    }
    case "revert": {
      const o = options(args, "mX", "S", [
        "--mainline",
        "--strategy",
        "--strategy-option"
      ])
      return any(o, [
        "--abort",
        "--quit",
        "--skip",
        "--no-edit",
        "-n",
        "--no-commit"
      ])
        ? []
        : ["GIT_EDITOR"]
    }
    case "tag": {
      const o = options(args, "mFu", "", [
        "--message",
        "--file",
        "--local-user",
        "--cleanup"
      ])
      if (any(o, ["-e", "--edit"])) {
        return ["GIT_EDITOR"]
      }
      const annotated = any(o, [
        "-a",
        "-s",
        "-u",
        "--annotate",
        "--sign",
        "--local-user"
      ])
      return annotated && !any(o, ["-m", "-F", "--message", "--file"])
        ? ["GIT_EDITOR"]
        : []
    }
    case "notes": {
      const o = options(args, "mFCc", "", [
        "--message",
        "--file",
        "--reuse-message",
        "--reedit-message",
        "--ref"
      ])
      const action = args.find(
        (a, i) => !a.startsWith("-") && args[i - 1] !== "--ref"
      )
      if (!["add", "append", "edit"].includes(action ?? "")) {
        return []
      }
      const edit = any(o, ["-c", "--reedit-message", "-e", "--edit"])
      const message = any(o, [
        "-m",
        "-F",
        "-C",
        "--message",
        "--file",
        "--reuse-message"
      ])
      return edit || !message ? ["GIT_EDITOR"] : []
    }
    case "config":
      return any(options(args), ["-e", "--edit"]) || args[0] === "edit"
        ? ["GIT_EDITOR"]
        : []
    case "add":
      return any(options(args), ["-e", "--edit"]) ? ["GIT_EDITOR"] : []
    case "branch":
      return args.includes("--edit-description") ? ["GIT_EDITOR"] : []
    case "merge":
      return args.includes("--continue") ? ["GIT_EDITOR"] : []
    default:
      return []
  }
}

function runGit(args: string[], timeout: number): string {
  const r = spawnSync("git", args, { encoding: "utf8", timeout })
  return r.status === 0 ? r.stdout : ""
}

// The untracked, non-ignored `__review_tmp__` folder in the repo holding `directory`, if any.
export function reviewTmpIn(directory: string): string | undefined {
  const top = runGit(
    ["-C", directory, "rev-parse", "--show-toplevel"],
    10_000
  ).trim()
  if (!top) {
    return undefined
  }
  for (const line of runGit(
    ["-C", top, "ls-files", "-z", "-o", "--exclude-standard"],
    20_000
  ).split("\0")) {
    const parts = line.split("/")
    const at = parts.indexOf("__review_tmp__")
    if (at >= 0) {
      return join(top, ...parts.slice(0, at + 1))
    }
  }
  return undefined
}

// Why `cmd` breaks a git rule, if it does.
export function gitBlocks({
  words,
  env,
  exported,
  here
}: Command): string | undefined {
  const git = parseGit(words)
  if (!git) {
    return undefined
  }
  const { config, dir, sub, args } = git
  const where = dir ? resolve(here, expandHome(dir)) : here
  const missing = editorsFor(sub, args).filter(
    (v) => !env.has(v) && !exported.has(v) && !config.has(EDITOR_CONFIG[v])
  )
  if (missing.length) {
    const prefix = missing.map((v) => `${v}=true`).join(" ")
    const orMessage = missing.includes("GIT_SEQUENCE_EDITOR")
      ? ""
      : ", or give the message on the command line"
    return `\`git ${sub}\` here opens an editor and hangs waiting for it: prefix it with \`${prefix}\`${orMessage}.`
  }
  if (sub === "add" || sub === "stage") {
    const found = reviewTmpIn(where)
    if (found) {
      return (
        `reviewers' scratch folder ${found} is untracked in this repo, and staging would commit it. ` +
        "Archive and remove only this review’s scratch files. Stop if unrelated files remain."
      )
    }
  }
  return undefined
}
