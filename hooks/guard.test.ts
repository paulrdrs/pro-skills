// Run: bun run test (or bun test hooks/)

import { afterAll, describe, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import copilot from "../com.github.copilot/hooks/hooks.json" with {
  type: "json"
}
import { check } from "./guard.ts"
import config from "./hooks.json" with { type: "json" }

const HERE = dirname(fileURLToPath(import.meta.url))
delete process.env.GIT_EDITOR
delete process.env.GIT_SEQUENCE_EDITOR
delete process.env.COPILOT_HOOK_DIR

const restricted = [
  "mcp__example__read",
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
]

test("each client registers the guard for shell, edit, MCP and delegation tools", () => {
  for (const manifest of [config, copilot]) {
    const hooks = manifest.hooks.PreToolUse.filter((entry) =>
      entry.hooks.some(
        (hook) =>
          hook.type === "command" &&
          hook.command.endsWith('/scripts/run.sh" guard')
      )
    )
    for (const tool of [
      "Bash",
      "Write",
      "Edit",
      "MultiEdit",
      "NotebookEdit",
      "apply_patch",
      ...restricted
    ]) {
      assert.ok(
        hooks.some(({ matcher }) => new RegExp(`^(?:${matcher})$`).test(tool)),
        tool
      )
    }
  }
})

describe("check", () => {
  test("applies the git rules to everyone", () => {
    assert.ok(check("git commit --amend", HERE))
    assert.ok(check("git commit --amend", HERE, "logic"))
    assert.equal(check("git merge x", HERE), undefined)
  })
  test("applies the reviewer rules to reviewers only", () => {
    assert.ok(check("git checkout -b x", HERE, "logic"))
    assert.equal(check("git checkout -b x", HERE), undefined)
    assert.equal(check("gh pr view 1", HERE), undefined)
  })
  test("counts editors set in Claude's environment", () => {
    process.env.GIT_EDITOR = process.env.GIT_SEQUENCE_EDITOR = "true"
    try {
      for (const cmd of [
        "git rebase -i main",
        "git commit --amend",
        "git rebase --continue"
      ]) {
        assert.equal(check(cmd, HERE), undefined, cmd)
      }
    } finally {
      delete process.env.GIT_EDITOR
      delete process.env.GIT_SEQUENCE_EDITOR
    }
    assert.ok(check("git commit --amend", HERE))
  })
})

describe("hook process", () => {
  const repo = mkdtempSync(join(tmpdir(), "guard-checkout-"))
  afterAll(() => rmSync(repo, { recursive: true, force: true }))
  const scratch = "__review_tmp__/logic-Abcd1234"
  mkdirSync(join(repo, scratch), { recursive: true })

  const run = (input: string, env: Record<string, string> = {}) =>
    spawnSync(process.execPath, ["--no-env-file", join(HERE, "guard.ts")], {
      input,
      encoding: "utf8",
      env: { ...process.env, ...env }
    })
  const bash = (command: string, extra = {}) =>
    JSON.stringify({
      tool_name: "Bash",
      cwd: repo,
      tool_input: { command },
      ...extra
    })

  for (const tool_name of restricted) {
    test(`denies ${tool_name} only for reviewers`, () => {
      const call = (agent_type?: string) =>
        JSON.stringify({ tool_name, agent_type })
      for (const agent of ["pro:reviewer-tests", "pro_reviewer_final"]) {
        const result = run(call(agent))
        assert.equal(result.status, 2)
        assert.match(result.stderr, /pro guard: Reviewers/)
      }
      const copilot = run(call("pro:reviewer-logic"), {
        COPILOT_HOOK_DIR: HERE
      })
      assert.equal(copilot.status, 0)
      assert.equal(JSON.parse(copilot.stdout).permissionDecision, "deny")
      for (const agent of [undefined, "default"]) {
        const result = run(call(agent))
        assert.equal(result.status, 0)
        assert.equal(result.stdout, "")
      }
    })
  }

  test("blocks with exit 2 and a message", () => {
    const r = run(bash("git commit --amend"))
    assert.equal(r.status, 2)
    assert.match(r.stderr, /^pro guard: /)
  })
  test("blocks a reviewer's checkout and its write outside the scratch", () => {
    const agent = { agent_id: "a1", agent_type: "pro:reviewer-logic" }
    assert.equal(run(bash("git checkout .", agent)).status, 2)
    assert.equal(run(bash("touch src.ts", agent)).status, 2)
    assert.equal(run(bash(`touch ${scratch}/proof.ts`, agent)).status, 0)
    assert.equal(
      run(bash(`touch ${scratch}/proof.ts`, { agent_type: "pro_reviewer_ui" }))
        .status,
      2
    )
    const write = (file_path: string, extra = {}) =>
      JSON.stringify({
        tool_name: "Write",
        cwd: repo,
        tool_input: { file_path },
        ...extra
      })
    assert.equal(run(write("Card.tsx", agent)).status, 2)
    assert.equal(
      run(write("__review_tmp__/logic-Abcd1234/a.test.ts", agent)).status,
      0
    )
    assert.equal(run(write("Card.tsx")).status, 0)
  })
  test("blocks a Codex reviewer's patch outside the scratch, by agent_type", () => {
    const patch = (path: string, extra = {}) =>
      JSON.stringify({
        tool_name: "apply_patch",
        cwd: repo,
        tool_input: {
          command: `*** Begin Patch\n*** Add File: ${path}\n+x\n*** End Patch`
        },
        ...extra
      })
    const agent = { agent_id: "a1", agent_type: "pro_reviewer_logic" }
    assert.equal(run(patch("src/a.ts", agent)).status, 2)
    assert.equal(
      run(patch("__review_tmp__/logic-Abcd1234/a.test.ts", agent)).status,
      0
    )
    assert.equal(run(patch("src/a.ts")).status, 0)
    assert.equal(run(patch("src/a.ts", { agent_type: "default" })).status, 0)
    assert.equal(run(bash("git checkout .", agent)).status, 2)
  })
  test("checks every reviewer edit tool and every file a patch touches", () => {
    const agent = { agent_type: "pro:reviewer-logic" }
    const tool = (tool_name: string, tool_input: object) =>
      JSON.stringify({ tool_name, cwd: repo, tool_input, ...agent })
    for (const name of ["Edit", "MultiEdit", "Write"]) {
      assert.equal(run(tool(name, { file_path: "src/a.ts" })).status, 2, name)
    }
    assert.equal(
      run(tool("NotebookEdit", { notebook_path: "src/a.ipynb" })).status,
      2
    )
    const patch = (...paths: string[]) =>
      `*** Begin Patch\n${paths.map((p) => `*** Add File: ${p}\n+x\n`).join("")}*** End Patch`
    assert.equal(
      run(tool("apply_patch", { input: patch("src/a.ts") })).status,
      2
    )
    assert.equal(
      run(
        tool("apply_patch", {
          command: patch("__review_tmp__/logic-Abcd1234/a.ts", "src/b.ts")
        })
      ).status,
      2
    )
    assert.equal(
      run(tool("Edit", { file_path: "__review_tmp__/logic-Abcd1234/a.ts" }))
        .status,
      0
    )
  })
  test("tells Copilot why in JSON, and stays silent otherwise", () => {
    const copilot = { COPILOT_HOOK_DIR: HERE }
    const r = run(bash("git commit --amend"), copilot)
    assert.equal(r.status, 0)
    const out = JSON.parse(r.stdout)
    assert.equal(out.permissionDecision, "deny")
    assert.match(out.permissionDecisionReason, /^pro guard: .+GIT_EDITOR/)
    const ok = run(bash("git status"), copilot)
    assert.deepEqual([ok.status, ok.stdout], [0, ""])
  })
  test("blocks a Copilot reviewer's edits, by path or as a bare patch", () => {
    const edit = (tool_name: string, tool_input: object | string) =>
      JSON.stringify({
        tool_name,
        cwd: repo,
        tool_input,
        agent_type: "pro:reviewer-logic"
      })
    const patch = (path: string) =>
      `*** Begin Patch\n*** Update File: ${path}\n@@\n-a\n+b\n*** End Patch\n`
    const copilot = { COPILOT_HOOK_DIR: HERE }
    for (const request of [
      (path: string) => edit("Write", { path }),
      (path: string) => edit("Edit", { path }),
      (path: string) => edit("Edit", patch(path))
    ]) {
      const denied = run(request("src/a.ts"), copilot)
      assert.equal(denied.status, 0)
      const out = JSON.parse(denied.stdout)
      assert.equal(out.permissionDecision, "deny")
      assert.match(out.permissionDecisionReason, /src\/a\.ts/)
      const ok = run(request(`${scratch}/a.ts`), copilot)
      assert.deepEqual([ok.status, ok.stdout], [0, ""])
    }
  })
  test("lets through", () => {
    for (const input of [
      bash("git status"),
      bash("echo 'unbalanced"),
      JSON.stringify({ tool_name: "Read", tool_input: { file_path: "/x" } }),
      "not json"
    ]) {
      assert.equal(run(input).status, 0, input)
    }
  })
})

test("the configured hook finds Bun on a minimal PATH and ignores project .env", () => {
  const home = mkdtempSync(join(tmpdir(), "guard-"))
  try {
    const install = join(home, "custom bun")
    mkdirSync(join(install, "bin"), { recursive: true })
    symlinkSync(process.execPath, join(install, "bin", "bun"))
    writeFileSync(
      join(home, ".env"),
      "GIT_EDITOR=true\nCOPILOT_HOOK_DIR=wrong\n"
    )
    const command = config.hooks.PreToolUse[0].hooks[0].command
    const result = spawnSync("/bin/sh", ["-c", command], {
      cwd: home,
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: "git commit" }
      }),
      encoding: "utf8",
      env: {
        HOME: home,
        BUN_INSTALL: install,
        PATH: "/usr/bin:/bin",
        CLAUDE_PLUGIN_ROOT: dirname(HERE)
      }
    })
    assert.equal(result.status, 2, result.stderr)
    assert.match(result.stderr, /pro guard: .*GIT_EDITOR/)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
