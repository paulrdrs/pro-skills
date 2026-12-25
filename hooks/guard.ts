// PreToolUse guard for Claude Code, Codex and GitHub Copilot CLI: applies the git rules (git-rules.ts) to every git
// command, and the reviewer rules (reviewer-rules.ts) to the review skills' reviewers, whose shell commands and file
// writes it checks (Claude Code's Write and Edit, Codex's apply_patch, either of them in Copilot). It lets through what
// it can't parse: it backs the rules up, nothing more. Exit 2 blocks the call and shows stderr to the model. Copilot
// shows the model only the exit code, so there the guard exits 0 and denies the call in JSON, with the reason.

import { readFileSync } from "node:fs"

import { gitBlocks } from "./git-rules.ts"
import {
  patchTargets,
  reviewerArea,
  reviewerBlocks,
  reviewerWriteBlocks
} from "./reviewer-rules.ts"
import { absolutePath, walk } from "./shell.ts"

// The reason to block `command`, or undefined. `reviewer`: the area of the reviewer running it, if any.
export function check(
  command: string,
  cwd: string,
  reviewer?: string
): string | undefined {
  const exported = new Set(
    Object.keys(process.env).filter((name) => process.env[name])
  )
  return walk(
    command,
    cwd,
    exported,
    (cmd) => (reviewer && reviewerBlocks(cmd, reviewer)) || gitBlocks(cmd)
  )
}

type HookInput = {
  tool_name?: string
  cwd?: string
  agent_type?: string
  // Copilot passes a GPT model's patch as the bare string.
  tool_input?: string | ToolInput
}

type ToolInput = {
  command?: string
  input?: string
  file_path?: string
  notebook_path?: string
  path?: string // Copilot's file_path
}

const EDIT_TOOLS = ["Write", "Edit", "MultiEdit", "NotebookEdit", "apply_patch"]

// The files an edit changes: the one it names, or each one its patch touches.
function editTargets(input: ToolInput): string[] {
  const target = input.file_path ?? input.notebook_path ?? input.path
  return target ? [target] : patchTargets(input.command ?? input.input ?? "")
}

export function main(): number {
  let data: HookInput
  try {
    data = JSON.parse(readFileSync(0, "utf8"))
  } catch {
    return 0
  }
  const reviewer = reviewerArea(data?.agent_type)
  const cwd = data?.cwd || process.cwd()
  const input =
    typeof data?.tool_input === "string"
      ? { input: data.tool_input }
      : (data?.tool_input ?? {})
  let reason: string | undefined
  if (data?.tool_name === "Bash") {
    reason = check(input.command ?? "", cwd, reviewer)
  } else if (reviewer && EDIT_TOOLS.includes(data?.tool_name ?? "")) {
    for (const target of editTargets(input)) {
      reason ??= reviewerWriteBlocks(absolutePath(cwd, target), reviewer)
    }
  }
  if (!reason) {
    return 0
  }
  const message = `pro guard: ${reason}`
  // Only Copilot sets this, and only for hooks.
  if (process.env.COPILOT_HOOK_DIR) {
    const deny = {
      permissionDecision: "deny",
      permissionDecisionReason: message
    }
    process.stdout.write(`${JSON.stringify(deny)}\n`)
    return 0
  }
  process.stderr.write(`${message}\n`)
  return 2
}

if (import.meta.main) {
  process.exitCode = main()
}
