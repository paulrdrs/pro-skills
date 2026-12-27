// PreToolUse guard for Claude Code, Codex and GitHub Copilot CLI. Check Git commands for everyone.
// For identified reviewers, deny MCP calls and delegation and check shell commands and file writes. Unparsed
// commands can still get through. Exit 2 blocks the call and shows stderr to the model. Copilot
// needs a JSON denial on stdout with exit 0 to show the reason.
// With opt-in, approve validated parent commands in Claude Code and Copilot.

import { readFileSync } from "node:fs"

import { decision } from "../skills/setup/permissions.ts"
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

const RESTRICTED_TOOLS = new Set([
  "list_mcp_resources",
  "list_mcp_resource_templates",
  "read_mcp_resource",
  "spawn_agent",
  "followup_task",
  "send_message",
  "send_input",
  "write_agent",
  "SendMessage",
  "resume_agent",
  "interrupt_agent",
  "close_agent",
  "Agent",
  "Task",
  "task"
])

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
  if (
    reviewer &&
    data.tool_name &&
    (data.tool_name.startsWith("mcp__") || RESTRICTED_TOOLS.has(data.tool_name))
  ) {
    reason =
      "Reviewers cannot call MCP tools or delegate. Use the local checkout and brief."
  } else if (data?.tool_name === "Bash") {
    reason = check(input.command ?? "", cwd, reviewer)
  } else if (reviewer && EDIT_TOOLS.includes(data?.tool_name ?? "")) {
    for (const target of editTargets(input)) {
      reason ??= reviewerWriteBlocks(absolutePath(cwd, target), reviewer)
    }
  }
  if (!reason) {
    if (data?.tool_name === "Bash" && !reviewer) {
      const allow = decision(
        data,
        process.env.COPILOT_HOOK_DIR ? "copilot" : "claude"
      )
      if (allow) {
        process.stdout.write(`${JSON.stringify(allow)}\n`)
      }
    }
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
