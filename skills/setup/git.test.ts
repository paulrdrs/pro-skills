import { afterEach, beforeEach, test } from "bun:test"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

let cwd: string
let base: string
const options = () => ({
  cwd,
  encoding: "utf8" as const,
  env: {
    PATH: process.env.PATH,
    HOME: cwd,
    GIT_CONFIG_NOSYSTEM: "1",
    XDG_CONFIG_HOME: join(cwd, ".config")
  }
})
const git = (...args: string[]) => execFileSync("git", args, options()).trim()
const run = (flags = ["--no-env-file"]) =>
  spawnSync(
    process.execPath,
    [...flags, join(import.meta.dir, "git.ts"), base],
    options()
  )
const plan = () => {
  const { status, stdout, stderr } = run()
  assert.equal(status, 0, stderr)
  return stdout.trim()
}
const set = (mode: string) =>
  git("config", "--global", "pro.reviewFixups", mode)

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "review-fixups-"))
  git("init", "-q", "-b", "feature")
  git("config", "user.email", "test@example.org")
  git("config", "user.name", "Reviewer")
  git("remote", "add", "origin", "../fixture")
  git("commit", "--allow-empty", "-m", "base")
  base = git("rev-parse", "HEAD")
  git("update-ref", "refs/remotes/origin/main", base)
  git("commit", "--allow-empty", "-m", "change")
})

afterEach(() => rmSync(cwd, { recursive: true, force: true }))

test("the documented pushes send only the reviewed branch and honor the lease", () => {
  const doc = readFileSync(
    join(import.meta.dir, "../review-loop/references/git.md"),
    "utf8"
  )
  const commands = Array.from(
    doc.split("## Publish")[1].matchAll(/\x60{3}sh\n([\s\S]*?)\n\x60{3}/g),
    (m) => m[1]
  )
  assert.ok(commands && commands.length === 2)
  git("init", "--bare", "-q", "remote.git")
  git("remote", "set-url", "origin", "./remote.git")
  git("config", "push.followTags", "true")
  git("config", "push.recurseSubmodules", "only")
  git("config", "remote.origin.push", "HEAD:refs/heads/extra")
  git("tag", "-a", "private", base, "-m", "local only")
  const publish = (
    cmd: string,
    tip: string,
    original?: string,
    approvedUrl = "./remote.git"
  ) =>
    spawnSync("sh", ["-c", cmd], {
      ...options(),
      env: {
        ...options().env,
        remote: "origin",
        approved_url: approvedUrl,
        branch: "feature",
        tip,
        original
      }
    })
  const refs = () => git("ls-remote", "--refs", "origin")
  const first = git("rev-parse", "HEAD")
  git("commit", "--allow-empty", "-qm", "later change")
  git("init", "--bare", "-q", "other.git")
  const rejectExtraDestinations = (
    cmd: string,
    tip: string,
    original?: string
  ) => {
    const expected = original ? `${original}\trefs/heads/feature` : ""
    const checkRefs = () => {
      assert.equal(refs(), expected)
      assert.equal(git("ls-remote", "--refs", "./other.git"), expected)
    }
    checkRefs()
    assert.notEqual(publish(cmd, tip, original, "./other.git").status, 0)
    checkRefs()
    git("remote", "set-url", "--add", "--push", "origin", "./remote.git")
    git("remote", "set-url", "--add", "--push", "origin", "./other.git")
    assert.notEqual(publish(cmd, tip, original).status, 0)
    checkRefs()
    git("config", "--unset-all", "remote.origin.pushurl")
  }
  rejectExtraDestinations(commands[0], first)
  const normal = publish(commands[0], first)
  assert.equal(normal.status, 0, normal.stderr)
  assert.equal(refs(), `${first}\trefs/heads/feature`)
  git("switch", "-q", "--detach", base)
  git("commit", "--allow-empty", "-qm", "replacement")
  const next = git("rev-parse", "HEAD")
  git("commit", "--allow-empty", "-qm", "another later change")
  // Both remotes must satisfy the lease so it can't mask a destination error.
  git(
    "push",
    "--quiet",
    "--no-follow-tags",
    "--recurse-submodules=no",
    "./other.git",
    `${first}:refs/heads/feature`
  )
  rejectExtraDestinations(commands[1], next, first)
  assert.notEqual(publish(commands[1], next, base).status, 0)
  assert.equal(refs(), `${first}\trefs/heads/feature`)
  const leased = publish(commands[1], next, first)
  assert.equal(leased.status, 0, leased.stderr)
  assert.equal(refs(), `${next}\trefs/heads/feature`)
})

test("folds a private branch by default unless disabled", () => {
  assert.equal(plan(), "fixup")
  set("never")
  assert.match(plan(), /^separate: .*never/)
})

test("a private branch made from origin/main tracks the verified default", () => {
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
  git("switch", "-q", "-c", "local", "origin/main")
  git("commit", "--allow-empty", "-m", "private")
  assert.equal(
    git("rev-parse", "--symbolic-full-name", "@{u}"),
    "refs/remotes/origin/main"
  )
  assert.equal(plan(), "fixup")
  // The default branch can advance without changing the merge base.
  git("update-ref", "refs/remotes/origin/main", "feature")
  assert.equal(plan(), "fixup")
  git("update-ref", "refs/remotes/origin/local", "HEAD")
  set("always")
  assert.match(plan(), /^separate: .*different upstream/)
})

test("a private branch needs evidence that its upstream is the review base", () => {
  git("branch", "--set-upstream-to=origin/main")
  assert.match(plan(), /^separate: .*verified origin default/)
  git("update-ref", "refs/remotes/origin/other", base)
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/other")
  assert.match(plan(), /^separate: .*verified origin default/)
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
  const unrelated = git("commit-tree", "HEAD^{tree}", "-m", "unrelated")
  git("update-ref", "refs/remotes/origin/main", unrelated)
  assert.match(plan(), /^separate: .*merge base/)
  git("update-ref", "refs/remotes/origin/main", base)
  base = git("rev-parse", "HEAD")
  git("commit", "--allow-empty", "-m", "later")
  assert.match(plan(), /^separate: .*merge base/)
})

test("tracking the default can't hide publication under another name", () => {
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
  git("branch", "--set-upstream-to=origin/main")
  git("tag", "published")
  assert.match(plan(), /^separate: .*tag/)
})

test("only global opt-in permits folding a published branch and pins its tip", () => {
  const tip = git("rev-parse", "HEAD")
  git("update-ref", "refs/remotes/origin/feature", tip)
  git("branch", "--set-upstream-to=origin/feature")
  git("commit", "--allow-empty", "-m", "local")
  git("config", "pro.reviewFixups", "always")
  assert.match(plan(), /^separate: .*opt-in/)
  set("always")
  assert.equal(plan(), `fixup published ${tip}`)
  git("update-ref", "refs/remotes/origin/other", tip)
  assert.match(plan(), /^separate: .*another remote branch/)
})

test("even with opt-in, keeps other branches and uncertain history intact", () => {
  set("always")
  git("update-ref", "refs/remotes/origin/feature", base)
  assert.match(plan(), /^separate: .*remote tip/)
  git("update-ref", "-d", "refs/remotes/origin/feature")
  git(
    "config",
    "remote.origin.fetch",
    "+refs/heads/main:refs/remotes/origin/main"
  )
  assert.match(plan(), /^separate: .*fetch refspec/)
})

test("an invalid mode fails without authorizing fixups", () => {
  set("alway")
  const { status, stdout, stderr } = run()
  assert.equal(status, 1)
  assert.equal(stdout, "")
  assert.match(stderr, /pro.reviewFixups/)
})

test("a separate push destination can't be verified from fetched refs", () => {
  git("remote", "set-url", "--push", "origin", "../other")
  assert.match(plan(), /^separate: .*push destination/)
})

test("keeps merges intact, even on a private branch", () => {
  git("checkout", "-q", "-b", "sibling", base)
  git("commit", "--allow-empty", "-m", "sibling")
  git("checkout", "-q", "feature")
  git("merge", "--no-edit", "sibling")
  assert.match(plan(), /^separate: .*includes a merge/)
})

test("checkout env files cannot opt into a published rewrite", () => {
  git("update-ref", "refs/remotes/origin/feature", "HEAD")
  git("config", "--file", "checkout.config", "pro.reviewFixups", "always")
  writeFileSync(join(cwd, ".env"), "GIT_CONFIG_GLOBAL=checkout.config\n")
  assert.match(plan(), /^separate: .*opt-in/)
  const unsafe = run([])
  assert.equal(unsafe.status, 1)
  assert.match(unsafe.stderr, /--no-env-file/)
})

test("a fast-forward brings in commits the current reviewer didn't create", () => {
  set("always")
  const other = git(
    "commit-tree",
    "HEAD^{tree}",
    "-p",
    "HEAD",
    "-m",
    "from another checkout"
  )
  git("update-ref", "refs/remotes/origin/feature", other)
  git("merge", "--ff-only", "origin/feature")
  git("commit", "--allow-empty", "-m", "local follow-up")
  assert.match(plan(), /^separate: .*ownership/)
})

test("a local commit by another author prevents rewriting the published range", () => {
  set("always")
  git(
    "commit",
    "--allow-empty",
    "--author=Alex <alex@example.org>",
    "-m",
    "shared work"
  )
  git("commit", "--allow-empty", "-m", "my work")
  git("update-ref", "refs/remotes/origin/feature", "HEAD")
  assert.match(plan(), /^separate: .*ownership/)
})

test("missing reflog evidence prevents a published rewrite", () => {
  set("always")
  git("update-ref", "refs/remotes/origin/feature", "HEAD")
  git("reflog", "expire", "--expire=all", "refs/heads/feature")
  assert.match(plan(), /^separate: .*ownership/)
})

test("a no-tags checkout cannot establish that the branch is private", () => {
  git("init", "--bare", "-q", "remote.git")
  git("remote", "set-url", "origin", "./remote.git")
  git(
    "push",
    "-q",
    "origin",
    `${base}:refs/heads/main`,
    "HEAD:refs/tags/released"
  )
  git("config", "remote.origin.tagOpt", "--no-tags")
  git("fetch", "-q", "origin")
  assert.equal(git("tag", "--list"), "")
  assert.match(plan(), /^separate: .*tag/)
  git("fetch", "-q", "--tags", "origin")
  git("config", "--unset", "remote.origin.tagOpt")
  assert.match(plan(), /^separate: .*tag/)
})
