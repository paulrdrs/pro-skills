import { afterEach, beforeEach, test } from "bun:test"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

let cwd: string
let base: string
const options = () => ({
  cwd,
  encoding: "utf8" as const,
  env: {
    PATH: process.env.PATH,
    TMPDIR: tmpdir(),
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

function commandsFor(section: string) {
  const doc = readFileSync(
    join(import.meta.dir, "../review-loop/references/git.md"),
    "utf8"
  )
  const body = doc.split(`## ${section}\n`)[1].split("\n## ")[0]
  return Array.from(
    body.matchAll(/\x60{3}sh\n([\s\S]*?)\n\x60{3}/g),
    (m) => m[1]
  )
}

function foldCommands() {
  const commands = commandsFor("Start replay")
  assert.equal(commands.length, 3)
  const [start, resume, verify] = commands
  const reviewed_tip = git("rev-parse", "HEAD")
  const reviewed_tree = git("rev-parse", `${reviewed_tip}^{tree}`)
  const shell = (cmd: string, extra = {}) =>
    spawnSync("sh", ["-c", cmd], {
      ...options(),
      env: {
        ...options().env,
        branch: "feature",
        // Keep the launcher's transpiler cache outside the checked files.
        BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
        runner: join(import.meta.dir, "../../scripts/run.sh"),
        base,
        reviewed_tip,
        reviewed_tree,
        ...extra
      }
    })
  return {
    rebase: (target: string) =>
      shell(start, { operation: "update", target, start_tip: reviewed_tip }),
    start: (operation = "fold") => shell(start, { operation }),
    resume: () => shell(resume),
    verify: (tip = git("rev-parse", "HEAD")) =>
      shell(verify, { folded_tip: tip })
  }
}

const stage = (sentence: string) => {
  writeFileSync(join(cwd, "guide.md"), `${sentence}\n`)
  git("add", "--", "guide.md")
}

function ignored(path: string) {
  writeFileSync(join(cwd, ".git/info/exclude"), "local*\n")
  writeFileSync(join(cwd, path), "private\n")
  assert.equal(git("status", "--porcelain", "--untracked-files=all"), "")
}

test("the replay check requires full IDs and a view of the entire checkout", () => {
  const check = (dir: string, tip: string, target: string) =>
    spawnSync(
      "sh",
      [
        join(import.meta.dir, "../../scripts/run.sh"),
        "git",
        "check-replay",
        tip,
        target
      ],
      {
        ...options(),
        cwd: dir
      }
    )
  const tip = git("rev-parse", "HEAD")
  const nested = join(cwd, "nested")
  mkdirSync(nested)
  assert.match(check(cwd, "HEAD", base).stderr, /full commit IDs/)
  assert.match(check(cwd, tip, "main").stderr, /full commit IDs/)
  assert.match(check(nested, tip, base).stderr, /checkout root/)
})

test("the replay check protects Unicode aliases and ignored nested repos", () => {
  git("config", "core.precomposeunicode", "false")
  git("switch", "-qc", "upstream", base)
  writeFileSync(join(cwd, "local-\u00e9"), "default\n")
  mkdirSync(join(cwd, "local"))
  writeFileSync(join(cwd, "local/config"), "default\n")
  git("add", "local-\u00e9", "local")
  git("commit", "-qm", "add defaults")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  const tip = git("rev-parse", "HEAD")
  const replay = foldCommands()
  for (const name of ["local-e\u0301", "local/config"]) {
    if (name.includes("/")) {
      git("init", "-q", "local")
    }
    ignored(name)
    const result = replay.rebase(target)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Replay may overwrite local work/)
    assert.equal(git("rev-parse", "HEAD"), tip)
    assert.equal(readFileSync(join(cwd, name), "utf8"), "private\n")
    rmSync(join(cwd, name))
  }
})

test("replay protects ignored case aliases in filenames and parent directories", () => {
  git("switch", "-qc", "upstream", base)
  writeFileSync(join(cwd, "localẞ"), "tracked\n")
  writeFileSync(join(cwd, "local-σ"), "tracked\n")
  mkdirSync(join(cwd, "local-dirß"))
  writeFileSync(join(cwd, "local-dirß/config"), "tracked\n")
  git("add", "localẞ", "local-σ", "local-dirß")
  git("commit", "-qm", "add defaults")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  const tip = git("rev-parse", "HEAD")
  const replay = foldCommands()
  for (const name of ["localß", "local-dirẞ", "localss", "local-ς"]) {
    ignored(name)
    const result = replay.rebase(target)
    assert.equal(readFileSync(join(cwd, name), "utf8"), "private\n")
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Replay may overwrite local work/)
    assert.equal(git("rev-parse", "HEAD"), tip)
    rmSync(join(cwd, name))
  }
})

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
  "replay stops when Git cannot list a writable directory",
  () => {
    const dir = join(cwd, "local")
    const file = join(dir, "config")
    git("switch", "-qc", "upstream", base)
    mkdirSync(dir)
    writeFileSync(file, "tracked\n")
    git("add", "local/config")
    git("commit", "-qm", "add default")
    const target = git("rev-parse", "HEAD")
    git("switch", "-q", "feature")
    const tip = git("rev-parse", "HEAD")
    mkdirSync(dir)
    ignored("local/config")
    const replay = foldCommands()
    const readable = replay.rebase(target)
    assert.match(readable.stderr, /Replay may overwrite local work/)
    chmodSync(dir, 0o300)
    try {
      const scan = spawnSync("git", ["ls-files", "--others", "-z"], options())
      assert.equal(scan.status, 0)
      assert.equal(scan.stdout, "")
      assert.match(scan.stderr, /local\//)
      const result = replay.rebase(target)
      assert.equal(readFileSync(file, "utf8"), "private\n")
      assert.notEqual(result.status, 0)
      assert.match(
        result.stderr,
        /Cannot verify replay paths with git ls-files/
      )
      assert.ok(result.stderr.includes(scan.stderr.trim()))
      assert.equal(git("rev-parse", "HEAD"), tip)
    } finally {
      chmodSync(dir, 0o700)
    }
  }
)

for (const autoMove of [false, true]) {
  for (const resume of [false, true]) {
    test(`directory rename protects ignored files (auto move ${autoMove}, resume ${resume})`, () => {
      mkdirSync(join(cwd, "old"))
      writeFileSync(join(cwd, "old/file"), "existing\n")
      stage("Original")
      git("add", "old")
      git("commit", "-qm", "add directory")
      git("switch", "-qc", "upstream")
      git("mv", "old", "new")
      stage("Upstream")
      git("commit", "-qm", "move directory")
      const target = git("rev-parse", "HEAD")
      git("switch", "-q", "feature")
      if (resume) {
        stage("Branch")
        git("commit", "-qm", "edit guide")
      }
      writeFileSync(join(cwd, "old/local.cfg"), "default\n")
      git("add", "old/local.cfg")
      git("commit", "-qm", "add default")
      if (autoMove) {
        git("config", "merge.directoryRenames", "true")
      }
      mkdirSync(join(cwd, "new"))
      ignored("new/local.cfg")
      const replay = foldCommands()
      let result = replay.rebase(target)
      if (resume) {
        assert.notEqual(result.status, 0)
        assert.equal(git("status", "--short"), "UU guide.md")
        stage("Resolved")
        result = replay.resume()
      }
      assert.equal(
        readFileSync(join(cwd, "new/local.cfg"), "utf8"),
        "private\n"
      )
      assert.equal(result.status, 0, result.stderr)
      assert.equal(git("show", "HEAD:old/local.cfg"), "default")
    })
  }
}

test("a file/directory conflict cannot replace an ignored backup", () => {
  git("switch", "-qc", "upstream", base)
  writeFileSync(join(cwd, "local"), "default\n")
  git("add", "local")
  git("commit", "-qm", "add default")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  mkdirSync(join(cwd, "local"))
  writeFileSync(join(cwd, "local/child"), "child\n")
  git("add", "local")
  git("commit", "-qm", "add directory")
  const tip = git("rev-parse", "HEAD")
  ignored("local~HEAD")
  const result = foldCommands().rebase(target)
  assert.equal(readFileSync(join(cwd, "local~HEAD"), "utf8"), "private\n")
  assert.match(result.stderr, /Replay may overwrite local work/)
  assert.equal(git("rev-parse", "HEAD"), tip)
})

test("editor backups do not block a fold that touches their originals", () => {
  stage("Use preview.")
  writeFileSync(join(cwd, "notes"), "notes\n")
  git("add", "notes")
  git("commit", "-qm", "add guide")
  stage("Use preview before deploying.")
  git("commit", "-qm", "fixup! add guide")
  writeFileSync(join(cwd, ".git/info/exclude"), "*~\n")
  mkdirSync(join(cwd, "notes~"))
  const backups = ["guide.md~", "notes~/draft"]
  for (const backup of backups) {
    writeFileSync(join(cwd, backup), "private\n")
  }
  assert.equal(git("status", "--porcelain", "--untracked-files=all"), "")
  const fold = foldCommands()
  const result = fold.start()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(fold.verify().status, 0)
  for (const backup of backups) {
    assert.equal(readFileSync(join(cwd, backup), "utf8"), "private\n")
  }
})

test("a new base cannot overwrite an ignored file or a directory containing one", () => {
  git("switch", "-qc", "upstream", base)
  writeFileSync(join(cwd, "local.cfg"), "default\n")
  git("add", "local.cfg")
  git("commit", "-qm", "add default")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  const tip = git("rev-parse", "HEAD")
  const file = join(cwd, "local.cfg")
  const replay = foldCommands()
  for (const name of ["local.cfg", "local.CFG", "local.cfg/private"]) {
    if (name.includes("/")) {
      mkdirSync(file)
    }
    ignored(name)
    const result = replay.rebase(target)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Replay may overwrite local work/)
    assert.equal(git("rev-parse", "HEAD"), tip)
    assert.equal(readFileSync(join(cwd, name), "utf8"), "private\n")
    rmSync(join(cwd, name))
  }
})

test("a fold protects ignored files at the base and intermediate steps", () => {
  writeFileSync(join(cwd, "local.cfg"), "default\n")
  git("add", "local.cfg")
  git("commit", "-qm", "add default")
  const withFile = git("rev-parse", "HEAD")
  stage("Use preveiw.")
  git("commit", "-qm", "add guide")
  git("rm", "-q", "local.cfg")
  git("commit", "-qm", "remove default")
  stage("Use preview.")
  git("commit", "-qm", "fixup! add guide")
  const tip = git("rev-parse", "HEAD")
  ignored("local.cfg")
  for (const start of [base, withFile]) {
    base = start
    const result = foldCommands().start()
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Replay may overwrite local work/)
    assert.equal(git("rev-parse", "HEAD"), tip)
    assert.equal(readFileSync(join(cwd, "local.cfg"), "utf8"), "private\n")
  }
})

test("a local file blocks a new child path but an unrelated cache does not", () => {
  git("switch", "-qc", "upstream", base)
  mkdirSync(join(cwd, "local"))
  writeFileSync(join(cwd, "local", "config"), "default\n")
  git("add", "local")
  git("commit", "-qm", "add default")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  ignored("local")
  const replay = foldCommands()
  assert.match(replay.rebase(target).stderr, /Replay may overwrite local work/)
  assert.equal(readFileSync(join(cwd, "local"), "utf8"), "private\n")
  rmSync(join(cwd, "local"))
  ignored("local-cache")
  const result = replay.rebase(target)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(cwd, "local-cache"), "utf8"), "private\n")
})

function diverge(upstream: string) {
  git("switch", "-qc", "upstream", base)
  stage(upstream)
  git("commit", "-qm", "upstream version")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  stage("Use preview.")
  git("commit", "-qm", "branch version")
  return target
}

test("an authorized rebase stops for an already-applied patch", () => {
  const target = diverge("Use preview.")
  const tip = git("rev-parse", "HEAD")
  const result = foldCommands().rebase(target)
  assert.notEqual(result.status, 0)
  assert.equal(git("rev-parse", "REBASE_HEAD"), tip)
  assert.equal(git("status", "--short"), "")
})

test("an authorized rebase keeps a patch that upstream later reverted", () => {
  const applied = diverge("Use preview.")
  git("switch", "-q", "upstream")
  git("revert", "--no-edit", applied)
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  const result = foldCommands().rebase(target)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(git("show", "HEAD:guide.md"), "Use preview.")
})

test("an authorized rebase leaves a known conflict for inspection", () => {
  const target = diverge("Use staging.")
  git("config", "rerere.enabled", "true")
  git("config", "rerere.autoupdate", "true")
  const train = spawnSync("git", ["rebase", target], options())
  assert.notEqual(train.status, 0)
  assert.equal(git("status", "--short"), "AA guide.md")
  stage("Discard this sentence.")
  git("rerere")
  git("rebase", "--abort")
  const result = foldCommands().rebase(target)
  assert.notEqual(result.status, 0)
  assert.equal(git("status", "--short"), "AA guide.md", result.stderr)
})

test("an authorized rebase onto a new base leaves other branches and fixups alone", () => {
  git("switch", "-qc", "upstream", base)
  git("commit", "--allow-empty", "-qm", "upstream")
  const target = git("rev-parse", "HEAD")
  git("switch", "-q", "feature")
  const first = git("rev-parse", "HEAD")
  git("branch", "keep", first)
  git("config", "rebase.updateRefs", "true")
  git("config", "rebase.autoSquash", "true")
  git("commit", "--allow-empty", "-qm", "fixup! change")
  const result = foldCommands().rebase(target)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(git("rev-parse", "keep"), first)
  assert.equal(git("rev-parse", "HEAD~2"), target)
  assert.equal(git("log", "-2", "--format=%s"), "fixup! change\nchange")
})

test("both rebase commands reject a different branch or tip before replay", () => {
  const fold = foldCommands()
  assert.notEqual(fold.start("unknown").status, 0)
  git("switch", "-qc", "other")
  assert.notEqual(fold.start().status, 0)
  assert.notEqual(fold.rebase(base).status, 0)
  git("switch", "-q", "feature")
  git("commit", "--allow-empty", "-qm", "unreviewed")
  const changed = git("rev-parse", "HEAD")
  assert.notEqual(fold.start().status, 0)
  assert.notEqual(fold.rebase(base).status, 0)
  assert.equal(git("rev-parse", "HEAD"), changed)
})

test("the documented fold resumes twice and keeps the later edit in its own commit", () => {
  stage("Use preveiw.")
  git("commit", "-qm", "add preview")
  const first = git("rev-parse", "--short", "HEAD")
  stage("Use preveiw before deploying.")
  git("commit", "-qm", "clarify when")
  stage("Use preview before deploying.")
  git("commit", "-qm", `fixup! ${first}`)
  const fold = foldCommands()
  const conflict = (result: ReturnType<typeof fold.start>) => {
    assert.notEqual(result.status, 0)
    assert.equal(git("status", "--short"), "UU guide.md", result.stderr)
  }
  const before = git("rev-parse", "HEAD")
  git("branch", "keep", first)
  git("config", "rebase.updateRefs", "true")
  git("config", "rerere.enabled", "true")
  git("config", "rerere.autoupdate", "true")

  // Teach Git both resolutions. The documented commands must still expose
  // both conflicts for inspection, even with automatic staging enabled.
  const replay = (...args: string[]) =>
    spawnSync("git", ["rebase", ...args], {
      ...options(),
      env: { ...options().env, GIT_EDITOR: "true", GIT_SEQUENCE_EDITOR: "true" }
    })
  conflict(replay("-i", "--autosquash", "--no-update-refs", base))
  stage("Use preview.")
  conflict(replay("--continue"))
  stage("Discard this sentence.")
  git("rerere")
  git("rebase", "--abort")
  assert.equal(git("rev-parse", "HEAD"), before)

  conflict(fold.start())
  stage("Use preview.")
  conflict(fold.resume())
  assert.equal(git("show", "HEAD:guide.md"), "Use preview.")
  stage("Use preview before deploying.")
  const done = fold.resume()
  assert.equal(done.status, 0, done.stderr)
  const verified = fold.verify()
  assert.equal(verified.status, 0, verified.stderr)
  assert.equal(git("rev-parse", "--short", "keep"), first)
  assert.equal(git("show", "HEAD^:guide.md"), "Use preview.")
  assert.equal(git("log", "-2", "--format=%s"), "clarify when\nadd preview")
})

test("both rebase commands refuse to autostash edits that arrive after prep", () => {
  git("config", "rebase.autoStash", "true")
  const file = join(cwd, "guide.md")
  writeFileSync(file, "guide\n")
  git("add", "guide.md")
  git("commit", "-qm", "add guide")
  const tip = git("rev-parse", "HEAD")
  const fold = foldCommands()
  writeFileSync(file, "unrelated\n")
  assert.notEqual(fold.start().status, 0)
  assert.notEqual(fold.rebase(base).status, 0)
  assert.equal(git("rev-parse", "HEAD"), tip)
  assert.equal(readFileSync(file, "utf8"), "unrelated\n")
  assert.equal(git("stash", "list"), "")
})

test("fold verification rejects a different tree, stale tip, switched branch or new work", () => {
  const fold = foldCommands()
  const tip = git("rev-parse", "HEAD")
  assert.equal(fold.verify().status, 0)
  git("commit", "--allow-empty", "-qm", "another commit")
  assert.notEqual(fold.verify(tip).status, 0)
  assert.equal(fold.verify().status, 0)
  git("switch", "-qc", "other")
  assert.notEqual(fold.verify().status, 0)
  git("switch", "-q", "feature")
  git("config", "status.showUntrackedFiles", "no")
  writeFileSync(join(cwd, "late.md"), "other work")
  assert.notEqual(fold.verify().status, 0)
  git("add", "late.md")
  assert.notEqual(fold.verify().status, 0)
  git("commit", "-qm", "wrong resolution")
  assert.notEqual(fold.verify().status, 0)
  assert.equal(git("status", "--short"), "")
  assert.equal(git("show", "HEAD:late.md"), "other work")
})

test("identical content cannot hide a mode change or a leftover fixup", () => {
  writeFileSync(join(cwd, "guide.md"), "Use preview.\n")
  git("add", "guide.md")
  git("update-index", "--chmod=-x", "guide.md")
  git("commit", "-qm", "add preview")
  const fold = foldCommands()
  assert.equal(fold.verify().status, 0)
  const reviewed = git("rev-parse", "HEAD")
  git("config", "core.filemode", "false")
  git("update-index", "--chmod=+x", "guide.md")
  git("commit", "-qm", "mode only")
  assert.equal(git("status", "--short"), "")
  assert.notEqual(fold.verify().status, 0)
  git("reset", "--keep", reviewed)
  assert.equal(fold.verify().status, 0)
  for (const prefix of ["fixup!", "squash!", "amend!"]) {
    git("commit", "--allow-empty", "-qm", `${prefix} add preview`)
    git("commit", "--allow-empty", "-qm", "later change")
    assert.notEqual(fold.verify().status, 0, prefix)
    git("reset", "--keep", reviewed)
  }
})

test("the documented pushes send only the reviewed branch and honor the lease", () => {
  const commands = commandsFor("Publish")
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
