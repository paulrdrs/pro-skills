import { afterEach, beforeEach, test } from "bun:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bump, MANIFESTS, nextMinor } from "./bump.ts"

const repo = join(import.meta.dir, "..")
const workflow = Bun.YAML.parse(
  readFileSync(join(repo, ".github/workflows/checks.yml"), "utf8")
) as {
  on: { push: { branches: string[] }; pull_request: { types: string[] } }
  jobs: Record<
    string,
    {
      if: string
      needs: string
      outputs: Record<string, string>
      steps: {
        if: string
        run: string
        id: string
        env: Record<string, string>
        with: Record<string, string>
      }[]
    }
  >
}
const { checks, release } = workflow.jobs
let root: string
// Never inherit the developer's repository, push targets, signing settings or hooks.
const fixtureEnv = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_ALLOW_PROTOCOL: "file"
}
const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: root,
    env: fixtureEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  }).trim()
const read = (path: string) => readFileSync(join(root, path), "utf8")
const write = (path: string, version: string) =>
  writeFileSync(
    join(root, path),
    `${JSON.stringify(
      { name: "pro", version, description: "Keep this." },
      null,
      2
    )}\n`
  )
const commit = () => {
  git("add", ...MANIFESTS)
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-qm",
    "change"
  )
  return git("rev-parse", "HEAD")
}
let base: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "bump-"))
  mkdirSync(join(root, ".claude-plugin"))
  git("init", "-q", "-b", "main")
  for (const path of MANIFESTS) {
    write(path, "0.1.0")
  }
  base = commit()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test("next minor keeps the major, rolls over decimal digits and resets the patch", () => {
  assert.equal(nextMinor("1.9.3"), "1.10.0")
  for (const bad of ["0.1", "0.01.0", "0.1.0-beta"]) {
    assert.throws(() => nextMinor(bad), /isn't a major.minor.patch/)
  }
})

test("a PR bumps both manifests once and keeps the rest of the plugin metadata", () => {
  const original = MANIFESTS.map(read)
  assert.equal(bump(root, base), "0.2.0")
  assert.equal(bump(root, base), "0.2.0")
  assert.equal(bump(root, base, true), "0.2.0")
  assert.deepEqual(
    MANIFESTS.map(read),
    original.map((text) => text.replace("0.1.0", "0.2.0"))
  )
})

test("only the version changes in the real manifests", () => {
  for (const path of MANIFESTS) {
    writeFileSync(join(root, path), readFileSync(join(repo, path)))
  }
  const original = MANIFESTS.map(read)
  const next = bump(root, commit())
  assert.deepEqual(
    MANIFESTS.map(read),
    original.map((text) =>
      text.replace(/"version": "[^"]+"/, `"version": "${next}"`)
    )
  )
})

for (const path of [...MANIFESTS, ".claude-plugin"]) {
  test(`rejects a symlink at ${path} even when the version matches`, () => {
    bump(root, base)
    const target = join(root, "target")
    renameSync(join(root, path), target)
    symlinkSync(target, join(root, path))
    assert.throws(() => bump(root, base, true), /without symlinks/)
  })
}

test("the workflow command emits the checked version and fails on a missing bump", () => {
  mkdirSync(join(root, "scripts"))
  writeFileSync(
    join(root, "scripts/bump.ts"),
    readFileSync(join(repo, "scripts/bump.ts"))
  )
  const output = join(root, "output")
  const step = checks.steps.find((s) => s.id === "version")
  assert.ok(step)
  const run = () =>
    execFileSync("bash", ["-ec", step.run], {
      cwd: root,
      env: { ...fixtureEnv, BASE: base, GITHUB_OUTPUT: output },
      stdio: "pipe"
    })
  assert.throws(run)
  assert.equal(git("diff", "--name-only"), "")
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, ["scripts/bump.ts", base, ...args], {
      cwd: root,
      env: fixtureEnv,
      stdio: "pipe"
    })
  assert.throws(() => cli("--chek"))
  assert.equal(git("diff", "--name-only"), "")
  cli()
  assert.throws(() => cli("--check", "extra"))
  run()
  assert.equal(read("output"), "version=0.2.0\n")
})

test("a competing PR must bump again after the first one lands", () => {
  bump(root, base)
  const merged = commit()
  assert.throws(() => bump(root, merged, true), /Expected 0.3.0.*found 0.2.0/)
  assert.equal(git("status", "--porcelain"), "")
  assert.equal(bump(root, merged), "0.3.0")
  assert.equal(bump(root, merged, true), "0.3.0")
})

test("refuses missing, mismatched and skipped versions without rewriting either file", () => {
  writeFileSync(join(root, MANIFESTS[1]), "{}")
  const missing = MANIFESTS.map(read)
  assert.throws(() => bump(root, base), /has no "version"/)
  assert.deepEqual(MANIFESTS.map(read), missing)
  write(MANIFESTS[1], "0.2.0")
  const mismatched = MANIFESTS.map(read)
  assert.throws(() => bump(root, base, true), /says 0.2.0/)
  assert.deepEqual(MANIFESTS.map(read), mismatched)
  assert.throws(() => bump(root, base), /says 0.2.0/)
  assert.deepEqual(MANIFESTS.map(read), mismatched)
  for (const path of MANIFESTS) {
    write(path, "0.3.0")
  }
  const before = MANIFESTS.map(read)
  assert.throws(() => bump(root, base, true), /Expected 0.2.0/)
  assert.throws(() => bump(root, base), /Expected 0.1.0 or 0.2.0/)
  assert.deepEqual(MANIFESTS.map(read), before)
})

test("a missing base or inconsistent base versions fail closed", () => {
  assert.throws(() => bump(root, "missing"))
  write(MANIFESTS[1], "0.2.0")
  const broken = commit()
  git("restore", "--source", base, "--", ...MANIFESTS)
  assert.throws(() => bump(root, broken, true), /says 0.2.0/)
})

test("only successful public upstream pushes to main can publish the checked version", () => {
  // A PR retargeted to main must rerun the version check it skipped on its old base.
  assert.deepEqual(workflow.on, {
    push: { branches: ["main"] },
    pull_request: { types: ["opened", "synchronize", "reopened", "edited"] }
  })
  assert.equal(release.needs, "checks")
  const conditions = release.if.split(/\s*&&\s*/).map((s) => s.trim())
  assert.deepEqual(conditions, [
    "github.event_name == 'push'",
    "github.ref == 'refs/heads/main'",
    "github.repository == 'paulrdrs/pro-skills'",
    "github.event.repository.visibility == 'public'"
  ])
  const step = checks.steps.find((s) => s.id === "version")
  assert.equal(
    step?.env.BASE,
    `\${{ github.event.pull_request.base.sha || github.event.before }}`
  )
  assert.equal(
    step.if.trim(),
    "github.base_ref == 'main' || (github.event_name == 'push' && github.repository == 'paulrdrs/pro-skills')"
  )
  assert.ok(!("continue-on-error" in step))
  assert.ok(!("continue-on-error" in checks))
  assert.match(step.run, /bun scripts\/bump.ts "\$BASE" --check/)
  assert.equal(checks.outputs.version, `\${{ steps.version.outputs.version }}`)
  assert.equal(release.steps[0].with.ref, `\${{ github.sha }}`)
  assert.equal(
    release.steps.at(-1)?.env.VERSION,
    `\${{ needs.checks.outputs.version }}`
  )
})

test("a clean PR tip cannot hide a skip directive earlier in the rebase push", () => {
  const step = checks.steps.find((s) => s.id === "skip-directives")
  assert.ok(step)
  assert.ok(!("continue-on-error" in step))
  assert.equal(step.if, "github.event_name == 'pull_request'")
  assert.equal(step.env.PR_BASE, `\${{ github.event.pull_request.base.sha }}`)
  assert.equal(step.env.PR_HEAD, `\${{ github.event.pull_request.head.sha }}`)
  const add = (message: string) =>
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "--allow-empty",
      "--cleanup=verbatim",
      "-qm",
      message
    )
  const run = (from: string) =>
    execFileSync("bash", ["-ec", step.run], {
      cwd: root,
      env: { ...fixtureEnv, PR_BASE: from, PR_HEAD: git("rev-parse", "HEAD") },
      stdio: "pipe"
    })
  for (const skip of [
    "[skip ci]",
    "[Skip CI]",
    "[ci skip]",
    "[no ci]",
    "[skip actions]",
    "[actions skip]",
    "\n\n\nSkip-Checks: true",
    "\n\n\nskip-checks:true",
    "\n\n\nskip-checks: true"
  ]) {
    const from = git("rev-parse", "HEAD")
    add(`docs: update examples ${skip}`)
    const skipped = git("rev-parse", "--short", "HEAD")
    add("feat: add export")
    assert.throws(
      () => run(from),
      new RegExp(
        `Remove GitHub Actions skip directives from these commits: ${skipped}`
      )
    )
    run(skipped)
  }
})

test("out-of-order runs tag their exact commits, never move main or replace an existing tag", () => {
  const remote = join(root, "remote.git")
  git("init", "--bare", "-q", "-b", "main", remote)
  git("remote", "add", "origin", remote)
  bump(root, base)
  const first = commit()
  bump(root, first)
  const second = commit()
  git("push", "-q", "origin", "main")
  const tag = (sha: string, version: string) =>
    execFileSync("bash", ["-ec", release.steps[1].run], {
      cwd: root,
      env: { ...fixtureEnv, GITHUB_SHA: sha, VERSION: version },
      stdio: "pipe"
    })
  tag(second, "0.3.0")
  tag(first, "0.2.0")
  tag(first, "0.2.0")
  assert.throws(() => tag(second, "0.2.0"))
  assert.throws(() => tag(second, ""))
  assert.equal(
    git("ls-remote", "--refs", "origin"),
    [
      `${second}\trefs/heads/main`,
      `${first}\trefs/tags/v0.2.0`,
      `${second}\trefs/tags/v0.3.0`
    ].join("\n")
  )
})
