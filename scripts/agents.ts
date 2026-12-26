// Keeps the reviewer agents in step with models.json, which holds one model list per harness. agents/*.md are the
// Claude Code agents: this writes their `model` and `effort` from the `claude` list. Codex reads custom agents only as
// TOML files in ~/.codex/agents/, not from a plugin, so this also writes codex/agents/*.toml from each agent's body
// and the `codex` list. Link that folder in once and edits reach it too:
//
//   bun run codex:link
//
// GitHub Copilot CLI reads a plugin's agents only from com.github.copilot/agents/, because the root plugin.json is an
// Agent Plugins manifest. This writes them there with the `copilot` list.
//
//   bun scripts/agents.ts          writes them all
//   bun scripts/agents.ts --check  exits 1 if any is out of date

import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"

const ROOT = dirname(import.meta.dirname)
const COPILOT_AGENTS = join("com.github.copilot", "agents")

export type Choice = { model: string; effort: string }
export type Models = {
  claude: Record<string, Choice>
  codex: Record<string, Choice>
  copilot: Record<string, Choice>
}

export type Agent = { name: string; description: string; body: string }

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/

// The frontmatter fields and body of an agent's markdown file.
export function parseAgent(markdown: string): Agent {
  const match = FRONTMATTER.exec(markdown)
  if (!match) {
    throw new Error("no frontmatter")
  }
  const fields: Record<string, string> = {}
  for (const line of match[1].split("\n")) {
    const at = line.indexOf(":")
    if (at > 0) {
      fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
  }
  for (const key of ["name", "description"]) {
    if (!fields[key]) {
      throw new Error(`frontmatter has no ${key}`)
    }
  }
  return {
    name: fields.name,
    description: fields.description,
    body: match[2].trim()
  }
}

// The agent's model or effort in `list`, or an error naming what's missing.
function choiceFor(
  list: Record<string, Choice>,
  harness: string,
  name: string
): Choice {
  const choice = list[name]
  if (!choice?.model || !choice?.effort) {
    throw new Error(
      `models.json has no ${harness} model and effort for ${name}`
    )
  }
  return choice
}

// `markdown` with the `model` and `effort` lines of its frontmatter replaced by `added`, which goes after
// `description`.
function withChoiceLines(markdown: string, added: string[]): string {
  const match = FRONTMATTER.exec(markdown)
  if (!match) {
    throw new Error("no frontmatter")
  }
  const lines = match[1].split("\n").filter((l) => !/^(model|effort):/.test(l))
  const at = lines.findIndex((l) => l.startsWith("description:")) + 1
  lines.splice(at, 0, ...added)
  return `---\n${lines.join("\n")}\n---\n${match[2]}`
}

// `markdown` with its frontmatter's `model` and `effort` set to `choice`.
export const withClaudeChoice = (markdown: string, choice: Choice) =>
  withChoiceLines(markdown, [
    `model: ${choice.model}`,
    `effort: ${choice.effort}`
  ])

// The Copilot agent for `markdown`: the same agent, since Copilot takes Claude Code's agent and tool names. It ignores
// `effort`. Its docs name `reasoningEffort`, but CLI 1.0.115 reads only `reasoning-effort`, so this writes both.
export const toCopilot = (markdown: string, choice: Choice) =>
  withChoiceLines(markdown, [
    "# Generated from agents/*.md and models.json by scripts/agents.ts. Edit those, then run it.",
    `model: ${choice.model}`,
    `reasoning-effort: ${choice.effort}`,
    `reasoningEffort: ${choice.effort}`
  ])

// The name Codex knows an agent by: `reviewer-logic` becomes `pro_reviewer_logic`.
export const codexAgentName = (name: string) =>
  `pro_${name.replaceAll("-", "_")}`

// Claude Code's names for this plugin's agents and skills, rewritten to Codex's.
const codexNames = (s: string) =>
  s
    .replace(/\bpro:(reviewer-[a-z]+)/g, (_, n) => codexAgentName(n))
    .replace(/\bpro:([a-z-]+)/g, "$$pro:$1")

// A TOML basic string.
const quote = (s: string) => JSON.stringify(s)

// The Codex agent for `agent`, with the model and effort `choice`.
export function toToml(agent: Agent, choice: Choice): string {
  const body = codexNames(agent.body)
  if (body.includes("'''")) {
    throw new Error(
      `${agent.name}: the body holds ''', which ends a TOML literal string`
    )
  }
  return [
    "# Generated from agents/*.md and models.json by scripts/agents.ts. Edit those, then run it.",
    `name = ${quote(codexAgentName(agent.name))}`,
    `description = ${quote(codexNames(agent.description))}`,
    `model = ${quote(choice.model)}`,
    `model_reasoning_effort = ${quote(choice.effort)}`,
    // Keep connected apps, plugins, personal context and permission requests out of the
    // review. The shell sandbox alone cannot restrict these capabilities.
    "features.apps = false",
    "features.plugins = false",
    "features.memories = false",
    "features.request_permissions_tool = false",
    "skills.include_instructions = false",
    `developer_instructions = '''\n${body}\n'''`,
    ""
  ].join("\n")
}

export const readModels = (root = ROOT): Models =>
  JSON.parse(readFileSync(join(root, "models.json"), "utf8"))

// Every file the agents should have, by path from the repo root: the agents' markdown with the Claude choices, and
// one Codex TOML and one Copilot agent for each.
export function expected(root = ROOT): Map<string, string> {
  const models = readModels(root)
  const files = new Map<string, string>()
  const names = readdirSync(join(root, "agents")).filter((f) =>
    f.endsWith(".md")
  )
  for (const file of names) {
    const markdown = readFileSync(join(root, "agents", file), "utf8")
    const agent = parseAgent(markdown)
    files.set(
      join("agents", file),
      withClaudeChoice(markdown, choiceFor(models.claude, "claude", agent.name))
    )
    files.set(
      join("codex", "agents", `${basename(file, ".md")}.toml`),
      toToml(agent, choiceFor(models.codex, "codex", agent.name))
    )
    files.set(
      join(COPILOT_AGENTS, `${basename(file, ".md")}.agent.md`),
      toCopilot(markdown, choiceFor(models.copilot, "copilot", agent.name))
    )
  }
  for (const harness of ["claude", "codex", "copilot"] as const) {
    for (const name of Object.keys(models[harness])) {
      if (!names.includes(`${name}.md`)) {
        throw new Error(
          `models.json lists ${harness} ${name}, but agents/${name}.md doesn't exist`
        )
      }
    }
  }
  return files
}

// The generated agents there are, wanted or not.
const generated = (root: string) =>
  [
    [join("codex", "agents"), ".toml"],
    [COPILOT_AGENTS, ".agent.md"]
  ].flatMap(([dir, suffix]) =>
    readdirSync(join(root, dir))
      .filter((f) => f.endsWith(suffix))
      .map((f) => join(dir, f))
  )

// The files that differ from what they should be, or are left over.
export function stale(root = ROOT): string[] {
  const want = expected(root)
  const out: string[] = []
  for (const [path, content] of want) {
    let have: string | undefined
    try {
      have = readFileSync(join(root, path), "utf8")
    } catch {
      have = undefined
    }
    if (have !== content) {
      out.push(path)
    }
  }
  return [...out, ...generated(root).filter((path) => !want.has(path))]
}

function main(args: string[]): number {
  if (args[0] === "--check") {
    const out = stale()
    if (out.length) {
      console.error(`out of date: ${out.join(", ")}. Run: bun run agents`)
      return 1
    }
    return 0
  }
  const want = expected()
  for (const path of generated(ROOT).filter((p) => !want.has(p))) {
    rmSync(join(ROOT, path))
  }
  for (const [path, content] of want) {
    writeFileSync(join(ROOT, path), content)
  }
  console.log(`wrote ${want.size} files from models.json`)
  return 0
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
