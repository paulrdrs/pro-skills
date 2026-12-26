// Run: bun run test (or bun test scripts/)
import { afterEach, beforeEach, describe, test } from "bun:test"
import assert from "node:assert/strict"
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { codexAgentsDir, link, reviewersDir } from "./codex-link.ts"

let dir: string
let target: string
let agents: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "codex-link-"))
  target = join(dir, "clone", "codex", "agents")
  mkdirSync(target, { recursive: true })
  agents = join(dir, "codex-home", "agents")
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("link", () => {
  test("creates the agents folder and the link", () => {
    assert.equal(link(target, agents), "linked")
    assert.equal(readlinkSync(join(agents, "pro")), target)
  })
  test("leaves a link that's already right", () => {
    link(target, agents)
    assert.equal(link(target, agents), "already linked")
  })
  test("moves a link to an older clone", () => {
    mkdirSync(agents, { recursive: true })
    symlinkSync(join(dir, "old"), join(agents, "pro"))
    assert.equal(link(target, agents), "relinked")
    assert.equal(readlinkSync(join(agents, "pro")), target)
  })
  test("refuses to replace a real folder", () => {
    mkdirSync(join(agents, "pro"), { recursive: true })
    writeFileSync(join(agents, "pro", "mine.toml"), "")
    assert.throws(() => link(target, agents), /isn't a link/)
  })
  test("leaves a regular file at the link path untouched", () => {
    mkdirSync(agents, { recursive: true })
    const path = join(agents, "pro")
    writeFileSync(path, "mine")
    assert.throws(() => link(target, agents), /isn't a link/)
    assert.ok(lstatSync(path).isFile())
    assert.equal(readFileSync(path, "utf8"), "mine")
  })
})

describe("codexAgentsDir", () => {
  test("follows CODEX_HOME", () =>
    assert.equal(codexAgentsDir({ CODEX_HOME: "/x" }), "/x/agents"))
  test("defaults to ~/.codex", () =>
    assert.equal(codexAgentsDir({}), join(homedir(), ".codex", "agents")))
})

describe("reviewersDir", () => {
  const own = join(import.meta.dir, "..", "codex", "agents")
  const toml = (folder: string, name: string) =>
    readFileSync(join(folder, `${name}.toml`), "utf8")

  test("is the plugin's folder when no Codex reviewer is changed", () => {
    assert.equal(reviewersDir({}, agents), own)
    const claude = { "reviewer-logic": { model: "opus" } }
    assert.equal(reviewersDir({ claude }, agents), own)
  })
  test("writes every reviewer, with the user's models", () => {
    const codex = { "reviewer-logic": { model: "gpt-mine" } }
    const out = reviewersDir({ codex }, agents)
    assert.equal(lstatSync(out).mode & 0o077, 0)
    assert.deepEqual(readdirSync(out).sort(), readdirSync(own).sort())
    assert.match(toml(out, "reviewer-logic"), /^model = "gpt-mine"$/m)
    assert.deepEqual(
      toml(out, "reviewer-logic")
        .split("\n")
        .filter((line) => /^(features|skills)\./.test(line)),
      toml(own, "reviewer-logic")
        .split("\n")
        .filter((line) => /^(features|skills)\./.test(line))
    )
    // Past the header, an unchanged reviewer is the plugin's own.
    const body = (s: string) => s.slice(s.indexOf("\n"))
    assert.equal(
      body(toml(out, "reviewer-tests")),
      body(toml(own, "reviewer-tests"))
    )
  })
  test("keeps user files out of the active set without removing them", () => {
    const codex = { "reviewer-logic": { effort: "low" } }
    const out = reviewersDir({ codex }, agents)
    link(out, agents)
    assert.equal(reviewersDir({ codex }, agents), out)
    writeFileSync(join(out, "reviewer-gone.toml"), "mine")
    const updated = reviewersDir({ codex }, agents)
    link(updated, agents)
    assert.equal(toml(out, "reviewer-gone"), "mine")
    assert.ok(!existsSync(join(agents, "pro", "reviewer-gone.toml")))
  })

  test("a clone inside CODEX_HOME survives overrides and a failed relink", () => {
    const home = dirname(agents)
    const clone = join(home, "pro-skills")
    for (const file of [
      "agents",
      "models.json",
      "scripts/agents.ts",
      "scripts/codex-link.ts",
      "skills/setup/models.ts"
    ]) {
      cpSync(join(import.meta.dir, "..", file), join(clone, file), {
        recursive: true
      })
    }
    const config = join(dir, "config", "pro-skills")
    mkdirSync(config, { recursive: true })
    writeFileSync(
      join(config, "models.json"),
      JSON.stringify({ codex: { "reviewer-logic": { effort: "high" } } })
    )
    const source = join(clone, "agents", "reviewer-logic.md")
    const edited = `${readFileSync(source, "utf8")}\nLocal edit.\n`
    writeFileSync(source, edited)
    const run = () =>
      Bun.spawnSync(
        [
          process.execPath,
          "--no-env-file",
          join(clone, "scripts/codex-link.ts")
        ],
        {
          env: { CODEX_HOME: home, XDG_CONFIG_HOME: dirname(config) }
        }
      )
    const first = run()
    assert.equal(first.exitCode, 0, first.stderr.toString())
    assert.equal(readFileSync(source, "utf8"), edited)
    const at = join(agents, "pro")
    const previous = readlinkSync(at)
    assert.deepEqual(readdirSync(at).sort(), readdirSync(own).sort())
    assert.match(toml(at, "reviewer-logic"), /Local edit\./)
    writeFileSync(source, "invalid")
    assert.equal(run().exitCode, 1)
    assert.equal(readlinkSync(at), previous)
    assert.match(toml(at, "reviewer-logic"), /Local edit\./)
    assert.equal(readFileSync(source, "utf8"), "invalid")
  })
})
