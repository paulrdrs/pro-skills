// One opt-in file per client. A changed installation path needs explicit repair.
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, isAbsolute, join } from "node:path"
import { HARNESSES, type Harness, personalPath } from "./models.ts"

const root = join(import.meta.dirname, "../..")
const launcher = join(root, "scripts/run.sh")
const safePath = /^\/[a-zA-Z0-9._/-]+$/

function location(client: Harness) {
  const path = join(
    dirname(personalPath()),
    "reviewer-permissions",
    `${client}.json`
  )
  if (!isAbsolute(path)) {
    throw new Error("Use absolute client and config paths")
  }
  return path
}

function contents(client: Harness, path: string) {
  const record = JSON.stringify({
    plugin: "pro-skills",
    client,
    launcher: path
  })
  return `${record}\n`
}

function status(client: Harness, locked = false) {
  const path = location(client)
  if (!locked && lstatSync(`${path}.lock`, { throwIfNoEntry: false })) {
    throw new Error(`Automatic approval paused. Check setup lock: ${path}.lock`)
  }
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) {
    return "disabled"
  }
  if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mode & 0o022) {
    throw new Error(`Unsafe permission file: ${path}`)
  }
  const text = readFileSync(path, "utf8")
  if (text === contents(client, launcher)) {
    return "enabled"
  }
  try {
    const saved = JSON.parse(text)
    if (
      typeof saved.launcher === "string" &&
      safePath.test(saved.launcher) &&
      text === contents(client, saved.launcher)
    ) {
      return "stale"
    }
  } catch {
    /* Leave unrecognized files alone. */
  }
  throw new Error(`Unrecognized permission file. Inspect it manually: ${path}`)
}

export function main(args: string[]) {
  const [action, name] = args
  const client = name as Harness
  if (
    args.length !== 2 ||
    !HARNESSES.includes(client) ||
    !["status", "enable", "repair", "disable"].includes(action)
  ) {
    throw new Error(
      "usage: permissions <status|enable|repair|disable> <claude|codex|copilot>"
    )
  }
  const path = location(client)
  if (action !== "status") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    const lock = `${path}.lock`
    mkdirSync(lock, { mode: 0o700 })
    try {
      const current = status(client, true)
      if (action === "disable") {
        if (current !== "disabled") {
          unlinkSync(path)
        }
      } else if (current !== "enabled") {
        if (action === "repair" && current === "disabled") {
          throw new Error("Permissions are off. Enable them explicitly.")
        }
        if (action === "enable" && current === "stale") {
          throw new Error(
            "Installation changed. Use repair to approve the new path."
          )
        }
        if (!safePath.test(launcher) || realpathSync(launcher) !== launcher) {
          throw new Error(
            "Use a canonical plugin path without spaces or shell characters"
          )
        }
        const dest =
          current === "disabled" ? path : `${path}.${randomUUID()}.tmp`
        writeFileSync(dest, contents(client, launcher), {
          flag: "wx",
          mode: 0o600
        })
        if (dest !== path) {
          renameSync(dest, path)
        }
      }
    } finally {
      rmdirSync(lock)
    }
  }
  return report(client, status(client))
}

function launchLine() {
  const script = safePath.test(launcher)
    ? launcher
    : `'${launcher.replaceAll("'", "'\\''")}'`
  return `Launcher: /bin/sh ${script} reviewer`
}

function report(client: Harness, state: string) {
  return `${client}: ${state}\nFile: ${location(client)}\n${launchLine()}`
}

export function reviewStatus(client: Harness) {
  try {
    const state = status(client)
    const settings = report(client, state)
    if (state !== "enabled") {
      return settings
    }
    const guidance = trustedDirectory(realpathSync("."))
      ? "Use resolved paths (pwd -P) for --repo, --prompt and --proof. Create proof directories under umask 077."
      : "This checkout path needs ordinary approval. Check parent ownership, group or other write access and ACLs."
    return `${settings}\n${guidance}`
  } catch {
    return `${client}: permission settings unavailable. Check setup.\n${launchLine()}`
  }
}

function owned(path: string, kind: "file" | "directory" | "brief") {
  const info = lstatSync(path)
  return (
    (kind === "directory" ? info.isDirectory() : info.isFile()) &&
    // A second name for the brief could be inside the checkout.
    (kind !== "brief" || info.nlink === 1) &&
    info.uid === process.getuid?.() &&
    !(info.mode & 0o022)
  )
}

// Only the user or root may replace any component before the launcher reads it.
// Sticky temp roots protect entries owned by the user or root.
// Brief directories also have to be private and outside the checkout.
function trustedDirectory(parent: string, briefCheckout?: string) {
  // A case-insensitive filesystem may preserve different spellings of the same directory.
  const repo = briefCheckout
    ? lstatSync(briefCheckout, { bigint: true })
    : undefined
  const uid = BigInt(process.getuid?.() ?? -1)
  const directories: string[] = []
  for (let dir = parent; dir !== "/"; dir = dirname(dir)) {
    const stat = lstatSync(dir, { bigint: true })
    if (
      !stat.isDirectory() ||
      (repo && stat.dev === repo.dev && stat.ino === repo.ino) ||
      (repo && dir === parent && (stat.uid !== uid || stat.mode & 0o077n)) ||
      (stat.uid !== uid && stat.uid !== 0n) ||
      (stat.mode & 0o022n && !(stat.mode & 0o1000n))
    ) {
      return false
    }
    directories.push(dir)
  }
  if (process.platform !== "darwin") {
    return true
  }
  // macOS ACLs can grant directory changes beyond the mode bits. Decline
  // any grant, but tolerate deny-only ACLs such as the home directory's.
  const listing = spawnSync("/bin/ls", ["-ldne", ...directories], {
    env: { LC_ALL: "C" },
    encoding: "utf8",
    timeout: 2000
  })
  return (
    listing.status === 0 &&
    !listing.stderr &&
    !/^\s*\d+:.*\ballow\b/m.test(listing.stdout)
  )
}

// A package directory would make its siblings look external. An empty .git
// directory is not enough, and linked worktrees use a file instead.
function isCheckoutRoot(checkout: string) {
  const marker = lstatSync(join(checkout, ".git"))
  if (!marker.isDirectory() && !marker.isFile()) {
    return false
  }
  // Ignore checkout-local executables and inherited Git directory overrides.
  const git = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: checkout,
    env: {
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null"
    },
    encoding: "utf8",
    timeout: 2000
  })
  return git.status === 0 && git.stdout === `${checkout}\n`
}

// Canonical argv only. A refusal leaves regular commands subject to client permissions.
export function approved(
  client: Harness,
  cwd: string,
  args: string[]
): boolean {
  try {
    if (
      status(client) !== "enabled" ||
      !safePath.test(launcher) ||
      !isAbsolute(cwd)
    ) {
      return false
    }
    if (args.length === 2 && args[0] === "show" && args[1] === client) {
      return true
    }
    const start = args[0] === "start"
    const id = args[1]
    const role = start ? args[2] : id.split("-")[0]
    if (!["logic", "tests", "docs", "ui", "final"].includes(role)) {
      return false
    }
    if (
      start
        ? id !== client
        : args[0] !== "continue" ||
          !new RegExp(`^${role}-[a-zA-Z0-9]{6}$`).test(id)
    ) {
      return false
    }
    const rest = args.slice(start ? 3 : 2)
    if (rest.length !== 4 && rest.length !== 6) {
      return false
    }
    const [repoFlag, repo, promptFlag, prompt, proofFlag, proof] = rest
    if (
      repoFlag !== "--repo" ||
      promptFlag !== "--prompt" ||
      !safePath.test(repo) ||
      !safePath.test(prompt)
    ) {
      return false
    }
    const checkout = realpathSync(cwd)
    if (repo !== checkout || checkout === "/" || !trustedDirectory(checkout)) {
      return false
    }
    if (!isCheckoutRoot(checkout)) {
      return false
    }
    if (!start) {
      const folder = join(
        process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
        "pro-skills/reviewers",
        id
      )
      const file = join(folder, "state.json")
      if (
        !isAbsolute(folder) ||
        !owned(folder, "directory") ||
        !owned(file, "file")
      ) {
        return false
      }
      const state = JSON.parse(readFileSync(file, "utf8"))
      if (
        state.repo !== checkout ||
        state.area !== role ||
        !state.session ||
        !HARNESSES.includes(state.client)
      ) {
        return false
      }
    }
    if (!/\.(md|txt)$/.test(prompt) || !owned(prompt, "brief")) {
      return false
    }
    const brief = realpathSync(prompt)
    const parent = dirname(brief)
    if (brief !== prompt || !trustedDirectory(parent, checkout)) {
      return false
    }
    const temps = [tmpdir()]
    if (client === "claude") {
      temps.push(`/private/tmp/claude-${process.getuid?.()}`)
    }
    if (
      !temps.some(
        (t) => isAbsolute(t) && parent.startsWith(`${realpathSync(t)}/`)
      )
    ) {
      return false
    }
    if (rest.length === 6) {
      if (
        proofFlag !== "--proof" ||
        !safePath.test(proof) ||
        !owned(proof, "directory")
      ) {
        return false
      }
      const target = realpathSync(proof)
      if (
        target !== proof ||
        !trustedDirectory(target) ||
        !target.startsWith(`${checkout}/`) ||
        !new RegExp(`/__review_tmp__/${role}-[a-zA-Z0-9]{8}$`).test(target)
      ) {
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

export function decision(event: Record<string, unknown>, client: Harness) {
  if (
    event.tool_name !== "Bash" ||
    typeof event.cwd !== "string" ||
    event.hook_event_name !==
      (client === "codex" ? "PermissionRequest" : "PreToolUse") ||
    (client !== "codex" && event.turn_id)
  ) {
    return
  }
  if (
    [
      "agent_id",
      "agent_type",
      "parent_agent_id",
      "agentId",
      "agentType",
      "parentAgentId"
    ].some((k) => event[k])
  ) {
    return
  }
  const args = event.tool_input as Record<string, unknown> | undefined
  const command = args?.command
  if (
    typeof command !== "string" ||
    (client === "codex" &&
      (args?.sandbox_permissions !== "require_escalated" ||
        args?.additional_permissions ||
        args?.prefix_rule)) ||
    args?.dangerouslyDisableSandbox ||
    args?.requestSandboxBypass ||
    args?.requestUnsandboxedExecution
  ) {
    return
  }
  const prefix = `/bin/sh ${launcher} reviewer `
  if (!command.startsWith(prefix) || /[^a-zA-Z0-9._/ -]/.test(command)) {
    return
  }
  if (!approved(client, event.cwd, command.slice(prefix.length).split(" "))) {
    return
  }
  const allow = {
    permissionDecision: "allow",
    permissionDecisionReason: "Verified Pro Skills reviewer command"
  }
  if (client === "codex") {
    return {
      hookSpecificOutput: {
        hookEventName: "PermissionRequest",
        decision: { behavior: "allow" }
      }
    }
  }
  return client === "copilot"
    ? allow
    : { hookSpecificOutput: { hookEventName: "PreToolUse", ...allow } }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args[0] === "--hook") {
    try {
      const allow = decision(JSON.parse(readFileSync(0, "utf8")), "codex")
      if (allow) {
        console.log(JSON.stringify(allow))
      }
    } catch {
      /* No decision. */
    }
  } else {
    try {
      console.log(main(args))
    } catch (error) {
      console.error((error as Error).message)
      process.exitCode = 1
    }
  }
}
