// The user's own reviewer models. The plugin's models.json holds the defaults; this keeps what the user changed in
// a file outside the plugin, so updates leave it alone. Only changed fields are stored: the rest follows the
// defaults, future ones included.
//
//   bun --config=/dev/null --no-env-file models.ts show <claude|codex|copilot>
//   bun --config=/dev/null --no-env-file models.ts set <claude|codex|copilot> <reviewer|all> [--model <model>] [--effort <effort>]
//   bun --config=/dev/null --no-env-file models.ts reset <claude|codex|copilot> [<reviewer>]
//   bun --config=/dev/null --no-env-file models.ts route <reviewer|all> <claude|codex|copilot|default>
//
// Native Copilot agents keep their own settings. These choices apply to its CLI launcher.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { parseArgs } from "node:util"

import { type Choice, type Models, readModels } from "../../scripts/agents.ts"

export type Harness = keyof Models
type List = Record<string, Partial<Choice>>
export type Personal = Partial<Record<Harness, List>> & {
  runtimes?: Record<string, Harness>
}
type Env = Record<string, string | undefined>

export const HARNESSES: Harness[] = ["claude", "codex", "copilot"]
const EFFORTS: Record<Harness, string[]> = {
  copilot: ["low", "medium", "high", "xhigh", "max"],
  claude: ["low", "medium", "high", "xhigh", "max"],
  codex: ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"]
}
// Claude CLI accepts aliases and full claude-* model IDs.
const CLAUDE_MODELS = ["haiku", "sonnet", "opus", "fable"]

export const personalPath = (env: Env = process.env) =>
  join(
    env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "pro-skills",
    "models.json"
  )

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// Why `choice` can't be used in `harness`, if it can't.
function problem(harness: Harness, choice: Partial<Choice>) {
  const { model, effort } = choice
  if (
    harness === "claude" &&
    model &&
    !model.startsWith("claude-") &&
    !CLAUDE_MODELS.includes(model)
  ) {
    return `Claude Code takes ${CLAUDE_MODELS.join(", ")} or a claude-* ID, not "${model}"`
  }
  if (model !== undefined && !/^[\w][\w.:/-]*$/.test(model)) {
    return `"${model}" isn't a model name`
  }
  if (effort !== undefined && !EFFORTS[harness].includes(effort)) {
    return `effort is one of ${EFFORTS[harness].join(", ")}, not "${effort}"`
  }
  return undefined
}

// What the user changed, or {} without a file. A file that can't be used is an error, never silently the defaults.
export function readPersonal(path = personalPath()): Personal {
  let text: string
  try {
    text = readFileSync(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {}
    }
    throw error
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${path} isn't valid JSON`)
  }
  if (!isObject(data)) {
    throw new Error(`${path} isn't a JSON object`)
  }
  for (const harness of HARNESSES) {
    const list = data[harness] ?? {}
    if (!isObject(list)) {
      throw new Error(`${path}: ${harness} isn't an object`)
    }
    for (const [name, choice] of Object.entries(list)) {
      const fields = isObject(choice) ? Object.entries(choice) : undefined
      const known = fields?.every(
        ([key, value]) =>
          ["model", "effort"].includes(key) && typeof value === "string"
      )
      const why = known
        ? problem(harness, choice as Partial<Choice>)
        : "it takes only a model and an effort, as strings"
      if (why) {
        throw new Error(`${path}: ${harness} ${name}: ${why}`)
      }
    }
  }
  if (
    data.runtimes !== undefined &&
    (!isObject(data.runtimes) ||
      Object.entries(data.runtimes).some(
        ([name, client]) =>
          !Object.hasOwn(readModels().codex, name) ||
          !HARNESSES.includes(client as Harness)
      ))
  ) {
    throw new Error(`${path}: invalid reviewer runtimes`)
  }
  return data as Personal
}

export function fusion(harness: Harness, model?: string) {
  return harness === "copilot" && (model === "fusion" || model === "auto")
}

// The defaults for `harness` with the user's changes on top. A reviewer the plugin no longer has is left out.
export function merge(
  defaults: Models,
  personal: Personal,
  harness: Harness
): Record<string, Choice> {
  return Object.fromEntries(
    Object.entries(defaults[harness]).map(([name, choice]) => {
      const effective = { ...choice, ...personal[harness]?.[name] }
      if (fusion(harness, effective.model)) {
        effective.effort = "automatic"
      }
      return [name, effective]
    })
  )
}

// Whether the user changed a reviewer the plugin still has.
export const isChanged = (
  defaults: Models,
  personal: Personal,
  harness: Harness
) =>
  Object.keys(defaults[harness]).some(
    (name) => Object.keys(personal[harness]?.[name] ?? {}).length > 0
  )

// One line per reviewer, with the fields the user changed marked "(yours)".
export function show(
  defaults: Models,
  personal: Personal,
  harness: Harness
): string {
  return Object.entries(merge(defaults, personal, harness))
    .map(([name, choice]) => {
      const own = personal[harness]?.[name]
      const mark = (key: keyof Choice) =>
        `${key}=${choice[key]}${own?.[key] ? " (yours)" : ""}`
      return `${name}: ${mark("model")}, ${fusion(harness, choice.model) ? "effort=automatic" : mark("effort")}`
    })
    .join("\n")
}

const reviewers = (defaults: Models, harness: Harness, name: string) => {
  const names = Object.keys(defaults[harness])
  if (name === "all") {
    return names
  }
  if (!names.includes(name)) {
    throw new Error(`no reviewer "${name}": ${names.join(", ")}, or all`)
  }
  return [name]
}

// `personal` with `choice` set for a reviewer, or for all of them.
export function set(
  defaults: Models,
  personal: Personal,
  harness: Harness,
  name: string,
  choice: Partial<Choice>
): Personal {
  if (choice.model === undefined && choice.effort === undefined) {
    throw new Error("give a --model, an --effort or both")
  }
  const why = problem(harness, choice)
  if (why) {
    throw new Error(why)
  }
  const list: List = { ...personal[harness] }
  for (const reviewer of reviewers(defaults, harness, name)) {
    list[reviewer] = { ...list[reviewer], ...choice }
    if (choice.effort && fusion(harness, list[reviewer].model)) {
      throw new Error("Copilot Fusion manages effort automatically")
    }
  }
  return { ...personal, [harness]: list }
}

// `personal` with a reviewer, or all of `harness`, back on the defaults.
export function reset(
  personal: Personal,
  harness: Harness,
  name = "all"
): Personal {
  const { [harness]: list = {}, ...others } = personal
  if (name === "all") {
    return others
  }
  if (!list[name]) {
    throw new Error(`you haven't changed "${name}"`)
  }
  const { [name]: _, ...rest } = list
  return Object.keys(rest).length ? { ...others, [harness]: rest } : others
}

const USAGE = `usage: models.ts show <claude|codex|copilot>
       models.ts set <claude|codex|copilot> <reviewer|all> [--model <model>] [--effort <effort>]
       models.ts reset <claude|codex|copilot> [<reviewer>]
       models.ts route <reviewer|all> <claude|codex|copilot|default>`

export function main(args: string[], env: Env = process.env): string {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { model: { type: "string" }, effort: { type: "string" } }
  })
  const [command, harness, name] = positionals as [string, Harness, string?]
  if (command === "route" && name) {
    const path = personalPath(env)
    const personal = readPersonal(path)
    const runtimes = { ...personal.runtimes }
    for (const reviewer of reviewers(readModels(), "codex", harness)) {
      if (name === "default") {
        delete runtimes[reviewer]
      } else if (HARNESSES.includes(name as Harness)) {
        runtimes[reviewer] = name as Harness
      } else {
        throw new Error("Choose claude, codex, copilot or default")
      }
    }
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(
      path,
      `${JSON.stringify({ ...personal, runtimes }, null, 2)}\n`
    )
    return JSON.stringify(runtimes)
  }
  if (!HARNESSES.includes(harness)) {
    throw new Error(USAGE)
  }
  const path = personalPath(env)
  const defaults = readModels()
  let personal = readPersonal(path)
  if (command === "set" && name) {
    const choice = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== undefined)
    )
    personal = set(defaults, personal, harness, name, choice)
  } else if (command === "reset") {
    personal = reset(personal, harness, name)
  } else if (command !== "show") {
    throw new Error(USAGE)
  }
  if (command !== "show") {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(personal, null, 2)}\n`)
  }
  return show(defaults, personal, harness)
}

if (import.meta.main) {
  try {
    console.log(main(process.argv.slice(2)))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
