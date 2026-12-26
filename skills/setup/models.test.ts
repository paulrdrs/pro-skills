// Run: bun run test (or bun test skills/)
import { afterEach, beforeEach, describe, test } from "bun:test"
import assert from "node:assert/strict"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { readModels } from "../../scripts/agents.ts"
import {
  isChanged,
  main,
  merge,
  personalPath,
  readPersonal,
  show
} from "./models.ts"

const DEFAULTS = {
  claude: {
    "reviewer-logic": { model: "claude-sonnet", effort: "high" },
    "reviewer-tests": { model: "claude-haiku", effort: "medium" }
  },
  codex: { "reviewer-logic": { model: "gpt-x", effort: "low" } },
  copilot: {}
}

let dir: string
let env: Record<string, string>
let path: string
const run = (...args: string[]) => main(args, env)
const saved = () => JSON.parse(readFileSync(path, "utf8"))
const save = (text: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "models-"))
  env = { XDG_CONFIG_HOME: dir }
  path = personalPath(env)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("personalPath", () => {
  test("follows XDG_CONFIG_HOME", () =>
    assert.equal(path, join(dir, "pro-skills", "models.json")))
  test("defaults to ~/.config", () =>
    assert.equal(
      personalPath({}),
      join(homedir(), ".config", "pro-skills", "models.json")
    ))
})

describe("merge", () => {
  test("puts the user's fields over the defaults, one by one", () => {
    const personal = { claude: { "reviewer-logic": { effort: "low" } } }
    assert.deepEqual(merge(DEFAULTS, personal, "claude"), {
      "reviewer-logic": { model: "claude-sonnet", effort: "low" },
      "reviewer-tests": { model: "claude-haiku", effort: "medium" }
    })
  })
  test("leaves out a reviewer the plugin no longer has", () => {
    const personal = { codex: { "reviewer-gone": { model: "gpt-y" } } }
    assert.deepEqual(merge(DEFAULTS, personal, "codex"), DEFAULTS.codex)
    assert.equal(isChanged(DEFAULTS, personal, "codex"), false)
  })
})

test("show marks only the fields the user changed", () => {
  const personal = { claude: { "reviewer-logic": { model: "opus" } } }
  assert.equal(
    show(DEFAULTS, personal, "claude"),
    "reviewer-logic: model=opus (yours), effort=high\n" +
      "reviewer-tests: model=claude-haiku, effort=medium"
  )
})

describe("main", () => {
  test("show writes no file", () => {
    assert.doesNotMatch(run("show", "claude"), /yours/)
    assert.equal(existsSync(path), false)
  })
  test("set stores only what was given, and keeps earlier changes", () => {
    run("set", "claude", "reviewer-final", "--model", "sonnet")
    run("set", "codex", "reviewer-logic", "--effort", "high")
    const out = run("set", "claude", "reviewer-final", "--effort", "low")
    assert.match(
      out,
      /^reviewer-final: model=sonnet \(yours\), effort=low \(yours\)$/m
    )
    assert.deepEqual(saved(), {
      claude: { "reviewer-final": { model: "sonnet", effort: "low" } },
      codex: { "reviewer-logic": { effort: "high" } }
    })
  })
  test("set all changes every reviewer", () => {
    run("set", "claude", "all", "--model", "opus")
    assert.deepEqual(
      Object.keys(saved().claude).sort(),
      Object.keys(readModels().claude).sort()
    )
  })
  test("reset puts back one reviewer, then a whole client", () => {
    run("set", "claude", "all", "--effort", "low")
    run("set", "codex", "all", "--effort", "low")
    run("reset", "claude", "reviewer-logic")
    assert.equal(saved().claude["reviewer-logic"], undefined)
    assert.deepEqual(saved().claude["reviewer-tests"], { effort: "low" })
    assert.doesNotMatch(run("reset", "claude"), /yours/)
    assert.deepEqual(Object.keys(saved()), ["codex"])
  })
  test("Fusion suspends fixed effort and refuses explicit effort changes", () => {
    run("set", "copilot", "all", "--effort", "low")
    assert.match(
      run("set", "copilot", "all", "--model", "fusion"),
      /effort=automatic/
    )
    assert.throws(
      () => run("set", "copilot", "all", "--effort", "medium"),
      /automatically/
    )
    assert.match(run("set", "copilot", "all", "--model", "fixed"), /effort=low/)
  })
  test("routes independently of model settings", () => {
    run("set", "claude", "all", "--model", "claude-example")
    run("route", "all", "claude")
    run("route", "reviewer-tests", "copilot")
    assert.equal(saved().runtimes["reviewer-tests"], "copilot")
    run("route", "reviewer-tests", "default")
    assert.equal(saved().runtimes["reviewer-tests"], undefined)
    assert.equal(saved().runtimes["reviewer-logic"], "claude")
    run("route", "all", "default")
    assert.deepEqual(saved().runtimes, {})
    assert.equal(saved().claude["reviewer-tests"].model, "claude-example")
  })
  test("refuses what the client can't use, and writes nothing", () => {
    const bad: [string[], RegExp][] = [
      [["set", "claude", "all", "--model", "other"], /haiku, sonnet/],
      [["set", "claude", "all", "--effort", "ultra"], /effort is one of/],
      [["set", "codex", "all", "--model", "gpt 6"], /isn't a model name/],
      [["set", "claude", "reviewer-x", "--effort", "low"], /no reviewer/],
      [["set", "claude", "reviewer-logic"], /give a --model/],
      [["reset", "claude", "reviewer-logic"], /haven't changed/],
      [["route", "all", "bogus"], /Choose claude/],
      [["show", "other"], /usage/],
      [["set", "claude"], /usage/]
    ]
    for (const [args, message] of bad) {
      assert.throws(() => run(...args), message)
    }
    assert.equal(existsSync(path), false)
  })
})

describe("readPersonal", () => {
  test("is empty without a file", () =>
    assert.deepEqual(readPersonal(path), {}))
  test("refuses a broken file instead of falling back", () => {
    const bad: [string, RegExp][] = [
      [
        '{"runtimes":{"reviewer-logic":"unknown"}}',
        /invalid reviewer runtimes/
      ],
      ['{"codex":{"reviewer-logic":{"model":"--x"}}}', /model name/],
      ["{", /isn't valid JSON/],
      ["[]", /isn't a JSON object/],
      ['{"claude": []}', /claude isn't an object/],
      ['{"claude": {"reviewer-logic": "opus"}}', /only a model and an effort/],
      ['{"claude": {"reviewer-logic": {"modle": "opus"}}}', /only a model/],
      ['{"claude": {"reviewer-logic": {"model": "gpt-x"}}}', /not "gpt-x"/]
    ]
    for (const [text, message] of bad) {
      save(text)
      assert.throws(() => readPersonal(path), message)
      assert.throws(() => run("set", "claude", "all", "--effort", "low"))
      assert.equal(readFileSync(path, "utf8"), text)
    }
  })
})
