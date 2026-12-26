// Run: bun run test (or bun test scripts/)
import { afterEach, describe, test } from "bun:test"
import assert from "node:assert/strict"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  codexAgentName,
  expected,
  parseAgent,
  readModels,
  stale,
  toCopilot,
  toToml,
  withClaudeChoice
} from "./agents.ts"

const MD = `---
name: reviewer-logic
description: Reviews behaviour. Used by the pro:review-loop skill.
model: sonnet
effort: high
tools: Read, Grep
---

You review **behaviour**. Hand anything else to \`pro:reviewer-tests\`.
`

describe("parseAgent", () => {
  test("reads the name, description and body", () => {
    const agent = parseAgent(MD)
    assert.equal(agent.name, "reviewer-logic")
    assert.match(agent.body, /^You review/)
  })
  test("refuses a file without a name or description", () => {
    assert.throws(() => parseAgent("no frontmatter"))
    assert.throws(() => parseAgent("---\nname: x\n---\nbody"), /description/)
  })
})

describe("withClaudeChoice", () => {
  test("replaces the model and effort, and keeps the rest", () => {
    const out = withClaudeChoice(MD, { model: "opus", effort: "low" })
    assert.match(out, /^model: opus$/m)
    assert.match(out, /^effort: low$/m)
    assert.doesNotMatch(out, /sonnet|high/)
    assert.match(out, /^tools: Read, Grep$/m)
    assert.equal(parseAgent(out).body, parseAgent(MD).body)
  })
  test("adds them after the description when missing", () => {
    const bare = "---\nname: x\ndescription: d\ntools: Read\n---\nbody\n"
    assert.equal(
      withClaudeChoice(bare, { model: "haiku", effort: "medium" }),
      "---\nname: x\ndescription: d\nmodel: haiku\neffort: medium\ntools: Read\n---\nbody\n"
    )
  })
})

describe("toToml", () => {
  const toml = toToml(parseAgent(MD), { model: "gpt-6.2-sol", effort: "high" })
  test("names the agent and takes the Codex choice", () => {
    assert.match(toml, /^name = "pro_reviewer_logic"$/m)
    assert.match(toml, /^model = "gpt-6\.2-sol"$/m)
    assert.match(toml, /^model_reasoning_effort = "high"$/m)
  })
  test("rewrites Claude Code's agent and skill names to Codex's", () => {
    assert.match(toml, /`pro_reviewer_tests`/)
    assert.match(toml, /the \$pro:review-loop skill/)
    assert.doesNotMatch(toml, /[^$]pro:/)
  })
  test("refuses a body that would end the TOML string", () => {
    assert.throws(
      () =>
        toToml(
          { ...parseAgent(MD), body: "a ''' b" },
          { model: "m", effort: "e" }
        ),
      /'''/
    )
  })
  test("agent names", () =>
    assert.equal(codexAgentName("reviewer-final"), "pro_reviewer_final"))
})

test("toCopilot sets the model and both spellings of the effort, and keeps the rest", () => {
  const out = toCopilot(MD, { model: "claude-opus-5.5", effort: "low" })
  assert.match(out, /^model: claude-opus-5\.5$/m)
  assert.match(out, /^reasoning-effort: low$/m)
  assert.match(out, /^reasoningEffort: low$/m)
  assert.doesNotMatch(out, /^effort:/m)
  assert.match(out, /^tools: Read, Grep$/m)
  assert.deepEqual(parseAgent(out), parseAgent(MD))
})

describe("models.json", () => {
  test("has a model and effort for every agent, in every harness", () => {
    const models = readModels()
    assert.deepEqual(Object.keys(models).sort(), ["claude", "codex", "copilot"])
    const agents = Object.keys(models.claude).sort()
    assert.deepEqual(Object.keys(models.codex).sort(), agents)
    assert.deepEqual(Object.keys(models.copilot).sort(), agents)
  })
  test("every shipped reviewer restricts connected tools", () => {
    const read = (file: string) =>
      readFileSync(join(import.meta.dir, "..", file), "utf8")
    for (const name of Object.keys(readModels().claude)) {
      for (const file of [
        `agents/${name}.md`,
        `com.github.copilot/agents/${name}.agent.md`
      ]) {
        const header = read(file).split("---\n")[1]
        assert.deepEqual(
          header.match(/^tools:.*$/gm),
          ["tools: Read, Grep, Glob, Bash, Write, Edit"],
          file
        )
      }
      const agent = Bun.TOML.parse(read(`codex/agents/${name}.toml`)) as Record<
        string,
        unknown
      >
      assert.deepEqual(
        agent.features,
        {
          apps: false,
          plugins: false,
          memories: false,
          request_permissions_tool: false
        },
        name
      )
      assert.deepEqual(agent.skills, { include_instructions: false }, name)
    }
  })
  test("the agents of every harness match it (run bun run agents)", () =>
    assert.deepEqual(stale(), []))
})

describe("a repo out of step with models.json", () => {
  const roots: string[] = []
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true })
    }
  })
  // A repo with agents/reviewer-logic.md and `models`, its generated files written as `expected` says.
  const repo = (models: object) => {
    const root = mkdtempSync(join(tmpdir(), "agents-"))
    roots.push(root)
    mkdirSync(join(root, "agents"))
    mkdirSync(join(root, "codex", "agents"), { recursive: true })
    mkdirSync(join(root, "com.github.copilot", "agents"), { recursive: true })
    writeFileSync(join(root, "agents", "reviewer-logic.md"), MD)
    writeFileSync(join(root, "models.json"), JSON.stringify(models))
    return root
  }
  const choice = { model: "m", effort: "high" }
  const all = {
    claude: { "reviewer-logic": choice },
    codex: { "reviewer-logic": choice },
    copilot: { "reviewer-logic": choice }
  }
  const generate = (root: string) => {
    for (const [path, content] of expected(root)) {
      writeFileSync(join(root, path), content)
    }
  }

  test("an agent with no effort in a list", () => {
    const root = repo({
      ...all,
      codex: { "reviewer-logic": { model: "m" } }
    })
    assert.throws(
      () => expected(root),
      /no codex model and effort for reviewer-logic/
    )
  })
  test("a list naming an agent that has no file", () => {
    const root = repo({
      ...all,
      claude: { ...all.claude, "reviewer-gone": choice }
    })
    assert.throws(
      () => expected(root),
      /lists claude reviewer-gone, but agents\/reviewer-gone.md doesn't exist/
    )
  })
  test("in step once generated", () => {
    const root = repo(all)
    generate(root)
    assert.deepEqual(stale(root), [])
  })
  test("a left-over generated agent", () => {
    const root = repo(all)
    generate(root)
    const gone = [
      "codex/agents/reviewer-gone.toml",
      "com.github.copilot/agents/reviewer-gone.agent.md"
    ]
    for (const path of gone) {
      writeFileSync(join(root, path), "")
    }
    assert.deepEqual(stale(root), gone)
  })
  test("a generated file edited by hand", () => {
    const root = repo(all)
    generate(root)
    writeFileSync(join(root, "codex", "agents", "reviewer-logic.toml"), "x")
    assert.deepEqual(stale(root), ["codex/agents/reviewer-logic.toml"])
  })
})
