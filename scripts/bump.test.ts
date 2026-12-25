// Run: bun run test (or bun test scripts/)
import { afterEach, beforeEach, describe, test } from "bun:test"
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

import { bump, MANIFESTS, nextMinor } from "./bump.ts"

const manifest = (version: string) =>
  `{\n  "name": "pro",\n  "version": "${version}",\n  "description": "Keep this."\n}\n`

let root: string
const write = (path: string, text: string) =>
  writeFileSync(join(root, path), text)
const read = (path: string) => readFileSync(join(root, path), "utf8")

test("a late check for a different commit cannot displace the pending release", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      join(import.meta.dir, "../.github/workflows/release.yml"),
      "utf8"
    )
  ) as { concurrency: { group: string } }
  assert.match(
    workflow.concurrency.group,
    /\$\{\{\s*github\.event\.workflow_run\.head_sha\s*\}\}/
  )
})

test("only the public upstream repository can run the release job", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(
      join(import.meta.dir, "../.github/workflows/release.yml"),
      "utf8"
    )
  ) as { jobs: { release: { if: string } } }
  const conditions = workflow.jobs.release.if
    .split(/\s*&&\s*/)
    .map((s) => s.trim())
  assert.ok(conditions.includes("github.repository == 'paulrdrs/pro-skills'"))
  assert.ok(
    conditions.includes("github.event.repository.visibility == 'public'")
  )
})

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "bump-"))
  mkdirSync(join(root, ".claude-plugin"))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe("nextMinor", () => {
  test("raises the minor and resets the patch", () =>
    assert.equal(nextMinor("0.3.1"), "0.4.0"))
  test("keeps the major", () => assert.equal(nextMinor("1.9.0"), "1.10.0"))
  test("refuses anything but major.minor.patch", () =>
    assert.throws(() => nextMinor("0.1"), /isn't a major.minor.patch/))
})

describe("bump", () => {
  test("writes the next version into both manifests and returns it", () => {
    for (const path of MANIFESTS) {
      write(path, manifest("0.1.0"))
    }
    assert.equal(bump(root), "0.2.0")
    for (const path of MANIFESTS) {
      assert.equal(read(path), manifest("0.2.0"))
    }
  })
  test("changes nothing when the manifests disagree", () => {
    write(MANIFESTS[0], manifest("0.1.0"))
    write(MANIFESTS[1], manifest("0.2.0"))
    assert.throws(() => bump(root), /says 0\.2\.0, plugin\.json says 0\.1\.0/)
    assert.equal(read(MANIFESTS[0]), manifest("0.1.0"))
    assert.equal(read(MANIFESTS[1]), manifest("0.2.0"))
  })
  test("bumps a copy of this repo's own manifests", () => {
    const repo = join(import.meta.dir, "..")
    const ours = MANIFESTS.map((path) => readFileSync(join(repo, path), "utf8"))
    MANIFESTS.forEach((path, i) => {
      write(path, ours[i])
    })
    const next = bump(root)
    MANIFESTS.forEach((path, i) => {
      assert.equal(
        read(path),
        ours[i].replace(/"version": "[^"]+"/, `"version": "${next}"`)
      )
    })
  })
  test("refuses a manifest without a version line", () => {
    write(MANIFESTS[0], manifest("0.1.0"))
    write(MANIFESTS[1], `{ "name": "pro" }\n`)
    assert.throws(() => bump(root), /has no "version"/)
  })
})
