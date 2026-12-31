// Run: bun run test (or bun test scripts/)
import { describe, test } from "bun:test"
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

const ROOT = dirname(import.meta.dir)
const read = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"))

// Codex and Copilot read plugin.json, Claude Code .claude-plugin/plugin.json. Codex has its own marketplace; Copilot
// uses Claude Code's.
const codex = read("plugin.json")
const claude = read(".claude-plugin/plugin.json")
const marketplaces = [
  read(".claude-plugin/marketplace.json"),
  read(".agents/plugins/marketplace.json")
]

describe("the plugin manifests", () => {
  test("name the plugin and its version alike", () => {
    assert.equal(codex.name, "pro")
    assert.equal(claude.name, codex.name)
    assert.equal(claude.displayName, "Pro Skills")
    const { displayName = claude.displayName } = marketplaces[0].plugins[0]
    assert.equal(displayName, "Pro Skills")
    assert.equal(claude.version, codex.version)
    for (const marketplace of marketplaces) {
      assert.deepEqual(
        marketplace.plugins.map((p: { name: string }) => p.name),
        [codex.name]
      )
    }
  })
  test("point Codex at the hooks file", () => {
    const hooks = codex.extensions?.["com.openai"]?.hooks
    assert.equal(hooks, "./hooks/codex.json")
    const registry = read(hooks).hooks
    assert.deepEqual(
      registry.PreToolUse,
      read("hooks/hooks.json").hooks.PreToolUse
    )
    assert.equal(registry.PermissionRequest[0].matcher, "Bash")
    assert.match(
      registry.PermissionRequest[0].hooks[0].command,
      /run\.sh" permission-request$/
    )
    assert.ok(existsSync(join(ROOT, hooks)))
  })
  test("give Copilot the same hooks, in the folder it reads", () =>
    assert.deepEqual(
      read("com.github.copilot/hooks/hooks.json"),
      read("hooks/hooks.json")
    ))
})

describe("skill discovery", () => {
  const skills = readdirSync(join(ROOT, "skills"), { withFileTypes: true })
  const decisionSkills = ["principles", "goals"]
  test("ships principles and goals without probe", () => {
    assert.ok(!existsSync(join(ROOT, "skills/probe/SKILL.md")))
    for (const name of decisionSkills) {
      assert.ok(
        skills.some((entry) => entry.isDirectory() && entry.name === name),
        `missing skills/${name}`
      )
    }
  })
  for (const { name } of skills.filter((entry) => entry.isDirectory())) {
    test(`${name} has matching skill metadata for Claude Code, Copilot and Codex`, () => {
      const dir = join(ROOT, "skills", name)
      const skill = readFileSync(join(dir, "SKILL.md"), "utf8")
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(skill)
      assert.ok(frontmatter)
      const metadata = Bun.YAML.parse(frontmatter[1]) as {
        name: string
        description: string
        "disable-model-invocation"?: boolean
      }
      const file = join(dir, "agents/openai.yaml")
      const codex = existsSync(file)
        ? (Bun.YAML.parse(readFileSync(file, "utf8")) as {
            policy?: { allow_implicit_invocation?: boolean }
          })
        : {}
      assert.equal(metadata.name, name)
      if (decisionSkills.includes(name)) {
        assert.equal(
          metadata["disable-model-invocation"],
          true,
          "Project decision skills need explicit invocation"
        )
      }
      if (name === "done") {
        assert.equal(
          metadata["disable-model-invocation"],
          true,
          "Cleanup needs explicit invocation"
        )
      }
      if (name === "review-loop") {
        assert.match(metadata.description, /the usual review/i)
        assert.match(metadata.description, /review with subagents/i)
      }
      if (name === "peer-review" || name === "review-loop") {
        assert.equal(
          metadata["disable-model-invocation"] ?? false,
          name === "peer-review",
          "Only the user starts peer-review. Agents can start review-loop."
        )
      }
      assert.equal(
        codex.policy?.allow_implicit_invocation ?? true,
        !metadata["disable-model-invocation"]
      )
    })
  }
})
