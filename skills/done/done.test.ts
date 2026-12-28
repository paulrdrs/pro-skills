import { afterEach, test } from "bun:test"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { checkAlias, pathKey } from "./done.ts"

let dir: string
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function fixture(format = "sha1") {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "done test-")))
  const repo = join(dir, "repo")
  const path = join(dir, "space here")
  const origin = join(dir, "origin.git")
  const env = {
    HOME: dir,
    PATH: `${dir}:${process.env.PATH}`,
    GIT_CONFIG_NOSYSTEM: "1"
  }
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim()
  git(
    dir,
    "init",
    "-q",
    `--object-format=${format}`,
    "--bare",
    "-b",
    "main",
    origin
  )
  git(dir, "init", "-q", `--object-format=${format}`, "-b", "main", repo)
  git(repo, "config", "user.name", "Example")
  git(repo, "config", "user.email", "example@example.org")
  writeFileSync(join(repo, "tracked"), "hello")
  writeFileSync(join(repo, ".gitignore"), "ignored\n")
  mkdirSync(join(repo, "sub"))
  writeFileSync(join(repo, "sub/file"), "hello")
  git(repo, "add", ".")
  git(repo, "commit", "-qm", "first")
  git(repo, "remote", "add", "origin", origin)
  git(repo, "push", "-q", "origin", "main")
  const sha = git(repo, "rev-parse", "HEAD")
  const ref = "refs/heads/feat/example"
  git(repo, "worktree", "add", "-q", "-b", "feat/example", path, "HEAD")
  const run = (args: string[], reason?: RegExp, cwd = repo) => {
    const result = spawnSync(
      "/bin/sh",
      [
        join(import.meta.dir, "../../scripts/run.sh"),
        "done",
        args[0],
        repo,
        ...args.slice(1)
      ],
      {
        cwd,
        timeout: 15000,
        encoding: "utf8",
        env: { ...env, GIT_DIR: origin }
      }
    )
    assert.equal(result.status, reason ? 1 : 0, result.stderr || result.stdout)
    if (reason) {
      assert.match(result.stderr, reason)
      return
    }
    return JSON.parse(result.stdout)
  }
  return { repo, path, sha, ref, run, git, origin }
}

test("scan is read only and removal leaves the branch and same-named neighbor alone", () => {
  const { repo, path, sha, ref, run, git } = fixture()
  const other = join(dir, "other", "space here")
  git(repo, "worktree", "add", "-q", "--detach", other, "HEAD")
  assert.deepEqual(run(["scan", path, sha, ref]), { ready: path })
  assert.ok(existsSync(path))
  assert.deepEqual(run(["remove", path, sha, ref]), { removed: path })
  assert.ok(!existsSync(path) && existsSync(other))
  assert.ok(!readdirSync(dir).some((name) => name.startsWith(".done-")))
  assert.equal(git(repo, "rev-parse", ref), sha)
})
test("protect primary, current, locked, aliased and mismatched checkouts", () => {
  const { repo, path, sha, ref, run, git } = fixture()
  const alias = join(dir, "alias")
  symlinkSync(path, alias)
  run(["remove", repo, sha, "refs/heads/main"], /exact linked/)
  run(["remove", alias, sha, ref], /exact linked/)
  run(["remove", path, sha, ref], /in use/, path)
  run(["remove", path, sha, "detached"], /changed/)
  run(["remove", path, "0".repeat(40), ref], /changed/)
  run(["remove", path, sha, ref], /in use/, join(path, "sub"))
  git(repo, "worktree", "lock", path)
  run(["remove", path, sha, ref], /locked/)
  assert.ok(existsSync(path))
})
test("recheck dirty, ignored and hidden changes after a clean scan", () => {
  const { path, sha, ref, run, git } = fixture()
  run(["scan", path, sha, ref])
  for (const name of ["note", "ignored", "tracked"]) {
    writeFileSync(join(path, name), "work")
    run(["remove", path, sha, ref], /uncommitted/)
    if (name !== "tracked") {
      rmSync(join(path, name))
    }
  }
  git(path, "update-index", "--assume-unchanged", "tracked")
  run(["remove", path, sha, ref], /hidden/)
  git(path, "update-index", "--no-assume-unchanged", "tracked")
  git(path, "update-index", "--skip-worktree", "tracked")
  run(["remove", path, sha, ref], /hidden/)
  git(path, "update-index", "--no-skip-worktree", "tracked")
  git(path, "add", "tracked")
  run(["remove", path, sha, ref], /uncommitted/)
  assert.ok(existsSync(path))
})
test("a local folder named origin cannot stand in for a missing remote", () => {
  const { repo, path, sha, ref, run, git, origin } = fixture()
  git(repo, "remote", "remove", "origin")
  symlinkSync(origin, join(repo, "origin"))
  assert.ok(git(repo, "ls-remote", "origin").includes(sha))
  run(["remove", path, sha, ref], /remote failed/)
  assert.ok(existsSync(path))
})

test("an unpublished detached commit stays even with stale tracking refs", () => {
  const { path, run, git, origin } = fixture()
  git(path, "checkout", "-q", "--detach")
  git(path, "commit", "--allow-empty", "-qm", "local")
  const sha = git(path, "rev-parse", "HEAD")
  git(path, "push", "-q", "origin", "HEAD:refs/heads/example")
  git(origin, "update-ref", "-d", "refs/heads/example")
  run(["remove", path, sha, "detached"], /not verified/)
  assert.ok(existsSync(path))
  git(path, "push", "-q", "origin", "HEAD:refs/heads/example")
  run(["remove", path, sha, "detached"])
  assert.ok(!existsSync(path))
})

function github() {
  const f = fixture()
  const { repo, git, sha } = f
  const slug = "example/project"
  const url = `https://github.com/${slug}.git`
  git(repo, "remote", "set-url", "origin", url)
  // Keep traffic local. Forward only ls-remote to the bare test origin.
  const actual = Bun.which("git")
  assert.ok(actual)
  writeFileSync(
    join(dir, "git"),
    `#!/bin/sh
if [ "$1" = rev-list ] && [ -f "$HOME/switch" ] && [ -f ".git/${f.ref}.lock" ]; then
  "${actual}" symbolic-ref HEAD refs/heads/feat/example || exit 1
fi
if [ "$1" = update-ref ] && [ -f "$HOME/reset-tip" ]; then
  "${actual}" update-ref ${f.ref} "$(cat "$HOME/reset-tip")" || exit 1
  "${actual}" update-ref ${f.ref} ${sha} || exit 1
fi
if [ "$1" = update-ref ] && [ -f "$HOME/race" ]; then
  "${actual}" update-ref refs/heads/feat/example HEAD
fi
if [ "$1" = update-ref ] && [ -f "$HOME/early-warning" ]; then
  echo warning >&2
  sleep 0.1
fi
if [ "$1" = update-ref ] && [ -f "$HOME/warn" ]; then
  "${actual}" "$@" && echo warning >&2
  exit $?
fi
if [ "$1" = ls-remote ]; then
 exec "${actual}" ls-remote --symref "$HOME/origin.git" HEAD 'refs/heads/*'
fi
exec "${actual}" "$@"
`,
    { mode: 0o700 }
  )
  writeFileSync(
    join(dir, "gh"),
    `#!/bin/sh
[ "$4" = "repos/example/project/pulls?state=closed&head=example%3Afeat%2Fexample&per_page=100" ] || exit 1
if [ -f "$HOME/advance" ]; then git update-ref refs/heads/feat/example HEAD; fi
cat "$HOME/response"
`,
    { mode: 0o700 }
  )
  const head = { ref: "feat/example", repo: { full_name: slug }, sha }
  const merged = {
    number: 7,
    merged_at: "today",
    base: { repo: head.repo },
    head
  }
  function respond(pr = merged) {
    writeFileSync(join(dir, "response"), JSON.stringify([pr]))
  }
  respond()
  return { ...f, merged, respond }
}

test("only a merged PR from the same repo, branch and exact tip permits branch cleanup", () => {
  const { repo, path, sha, ref, run, git, merged } = github()
  const branch = ["branch", ref, sha]
  run(branch, /in use/)
  run(["remove", path, sha, ref])
  for (const pr of [
    { ...merged, base: { repo: { full_name: "other/project" } } },
    { ...merged, merged_at: null },
    ...[
      { sha: "a".repeat(40) },
      { ref: "another" },
      { repo: { full_name: "fork/project" } }
    ].map((change) => ({ ...merged, head: { ...merged.head, ...change } }))
  ]) {
    writeFileSync(join(dir, "response"), JSON.stringify([pr]))
    run(branch, /matching merged/)
    assert.equal(git(repo, "rev-parse", ref), sha)
  }
  writeFileSync(join(dir, "response"), JSON.stringify([merged]))
  assert.deepEqual(run(["scan-branch", ref, sha]), { ready: ref, pr: 7 })
  assert.equal(git(repo, "rev-parse", ref), sha)
  git(repo, "bisect", "start")
  run(branch, /operation in progress/)
  git(repo, "bisect", "reset")
  git(repo, "config", "branch.feat/example.remote", "origin")
  writeFileSync(join(repo, ".git/config.lock"), "")
  assert.deepEqual(run(branch), { deleted: ref, pr: 7 })
  assert.equal(git(repo, "branch", "--list", "feat/example"), "")
  assert.equal(git(repo, "config", "branch.feat/example.remote"), "origin")
}, 20000)

test("reject malformed calls before cleanup", () => {
  const { path, sha, ref, run } = fixture()
  run(["other", path, sha, ref], /invalid/)
  run(["remove", path, sha, ref, "extra"], /invalid/)
  run(["remove", path, sha.slice(0, 7), ref], /full commit/)
  assert.ok(existsSync(path))
})

test("protect nested worktrees, private refs, bisects and nested Git history", () => {
  const { repo, path, sha, ref, run, git } = fixture()
  const remove = ["remove", path, sha, ref]
  git(path, "bisect", "start")
  run(remove, /operation in progress/)
  git(path, "bisect", "reset")
  for (const name of [
    "refs/worktree/save",
    "refs/bisect/save",
    "refs/rewritten/save"
  ]) {
    git(path, "update-ref", name, sha)
    run(remove, /private worktree/)
    git(path, "update-ref", "-d", name)
  }
  git(join(path, "sub"), "init", "-q")
  run(remove, /nested Git/)
  git(repo, "worktree", "add", "--detach", "-q", join(path, "ignored"), sha)
  run(remove, /nested worktree/)
  assert.ok(existsSync(join(path, "sub/.git")))
})

test("keep changes that arrive during remote verification or isolation", () => {
  const { path, sha, ref, run } = fixture()
  const actual = Bun.which("git")
  assert.ok(actual)
  for (const [condition, action, reason] of [
    ['[ "$1" = ls-remote ]', "echo warning >&2", /warned/],
    ['[ "$1" = ls-remote ]', 'touch "$HOME/space here/ignored"', /uncommitted/],
    [
      '[ "$1 $2" = "worktree move" ] && [ "$4" = "$HOME/space here" ]',
      'touch "$4/ignored"',
      /uncommitted/
    ]
  ] as const) {
    writeFileSync(
      join(dir, "git"),
      `#!/bin/sh
if ${condition}; then ${action}; fi
if [ "$1 $2" = "worktree move" ]; then touch "$HOME/moved"; fi
exec "${actual}" "$@"
`,
      { mode: 0o700 }
    )
    run(["remove", path, sha, ref], reason)
    assert.ok(existsSync(path))
    assert.ok(!readdirSync(dir).some((name) => name.startsWith(".done-")))
    assert.equal(existsSync(join(dir, "moved")), condition.includes("move"))
    if (action.startsWith("touch")) {
      rmSync(join(path, "ignored"))
    }
  }
})

test("a merged PR also verifies an unpublished worktree tip", () => {
  const { path, ref, run, git, merged, respond } = github()
  git(path, "commit", "-qm", "local", "--allow-empty")
  const sha = git(path, "rev-parse", "HEAD")
  run(["remove", path, sha, ref], /not verified/)
  respond({ ...merged, head: { ...merged.head, sha } })
  assert.deepEqual(run(["scan", path, sha, ref]), { ready: path, pr: 7 })
  assert.deepEqual(run(["remove", path, sha, ref]), { removed: path, pr: 7 })
}, 20000)

test("protect main, master and the remote default even when unused locally", () => {
  const { repo, origin, sha, ref, run, git, path } = github()
  run(["remove", path, sha, ref])
  git(repo, "checkout", "-q", "--detach")
  git(repo, "branch", "master")
  git(origin, "update-ref", ref, sha)
  git(origin, "symbolic-ref", "HEAD", ref)
  for (const target of [ref, "refs/heads/main", "refs/heads/master"]) {
    run(["branch", target, sha], /default or unknown/)
    assert.equal(git(repo, "rev-parse", target), sha)
  }
})

test("never delete a branch advanced before, during or after the PR lookup", () => {
  const { repo, path, sha, ref, run, git } = github()
  run(["remove", path, sha, ref])
  git(repo, "commit", "-qm", "later", "--allow-empty")
  const later = git(repo, "rev-parse", "HEAD")
  for (const stage of ["before", "advance", "race"]) {
    git(repo, "update-ref", ref, sha)
    if (stage === "before") {
      git(repo, "update-ref", ref, later)
    } else {
      writeFileSync(join(dir, stage), "")
    }
    run(["branch", ref, sha], stage === "race" ? /update-ref failed/ : /moved/)
    assert.equal(git(repo, "rev-parse", ref), later)
    if (stage !== "before") {
      rmSync(join(dir, stage))
    }
  }
})

test("keep a detached commit recoverable only through the worktree reflog", () => {
  const { path, sha, ref, run, git } = fixture()
  git(path, "checkout", "-q", "--detach")
  git(path, "commit", "-qm", "unpublished", "--allow-empty")
  const old = git(path, "rev-parse", "HEAD")
  git(path, "checkout", "-q", "feat/example")
  run(["remove", path, sha, ref], /reflog history/)
  assert.equal(git(path, "rev-parse", "HEAD@{1}"), old)
})

test("protect a linked branch during bisect and rebase", () => {
  const { repo, path, sha, ref, run, git } = github()
  git(path, "bisect", "start")
  git(path, "checkout", "-q", "--detach")
  run(["branch", ref, sha], /operation in progress/)
  git(path, "bisect", "reset")
  git(path, "checkout", "-q", "--detach")
  const admin = git(path, "rev-parse", "--absolute-git-dir")
  for (const name of ["rebase-apply", "rebase-merge"]) {
    const state = join(admin, name)
    mkdirSync(state)
    writeFileSync(join(state, "head-name"), `${ref}\n`)
    run(["branch", ref, sha], /operation in progress/)
    rmSync(state, { recursive: true })
  }
  assert.equal(git(repo, "rev-parse", ref), sha)
})

test("abort a prepared transaction if another checkout took the branch", () => {
  const { repo, path, sha, ref, run, git } = github()
  run(["remove", path, sha, ref])
  mkdirSync(join(repo, ".git/hooks"), { recursive: true })
  writeFileSync(
    join(repo, ".git/hooks/reference-transaction"),
    `#!/bin/sh
if [ "$1" = prepared ]; then
  echo "ref: refs/heads/feat/example" > .git/HEAD
fi
`,
    { mode: 0o700 }
  )
  run(["branch", ref, sha], /in use/)
  assert.equal(git(repo, "symbolic-ref", "HEAD"), ref)
  assert.equal(git(repo, "rev-parse", ref), sha)
})

test("report a missing branch if Git warns after committing the transaction", () => {
  const { repo, path, sha, ref, run, git } = github()
  run(["remove", path, sha, ref])
  writeFileSync(join(dir, "warn"), "")
  const result = run(["branch", ref, sha])
  assert.equal(result.missing, ref)
  assert.ok(result.warning)
  assert.equal(git(repo, "branch", "--list", "feat/example"), "")
})

const [major, minor] = execFileSync("git", ["--version"], { encoding: "utf8" })
  .split(" ")[2]
  .split(".")
  .map(Number)
test.skipIf(major === 2 && minor < 48)(
  "accept Git relative paths when supported",
  () => {
    const { repo, path, sha, ref, run, git } = fixture()
    git(repo, "worktree", "repair", "--relative-paths", path)
    run(["scan", path, sha, ref])
    run(["remove", path, sha, ref])
    assert.ok(!existsSync(path))
  }
)

function intercept(script: string) {
  const actual = Bun.which("git")
  assert.ok(actual)
  writeFileSync(
    join(dir, "git"),
    `#!/bin/sh
actual="${actual}"
${script}
exec "$actual" "$@"
`,
    { mode: 0o700 }
  )
}

test("leave the checkout isolated when another directory takes its place", () => {
  const { path, sha, ref, run } = fixture()
  intercept(`if [ "$1 $2" = "worktree move" ] && [ "$4" = "$HOME/space here" ]; then
    touch "$4/ignored"
    "$actual" "$@" && mkdir "$4"
    exit $?
  fi`)
  run(["remove", path, sha, ref], /inspect worktree at/)
  const container = readdirSync(dir).find((name) => name.startsWith(".done-"))
  assert.ok(container && existsSync(join(dir, container, "checkout/ignored")))
  assert.deepEqual(readdirSync(path), [])
})

test("report a warning after actual removal", () => {
  const { path, sha, ref, run } = fixture()
  intercept(`if [ "$1 $2" = "worktree remove" ]; then
    "$actual" "$@" && echo warning >&2
    exit $?
  fi`)
  run(["remove", path, sha, ref], /check removal of/)
  assert.ok(!existsSync(path))
})

for (const stage of ["ls-remote", "move"]) {
  test(`detect a different worktree after ${stage}`, () => {
    const { path, sha, ref, run } = fixture()
    intercept(`if [ "$1 $2" = "worktree move" ]; then touch "$HOME/moved"; fi
    if [ "$1" = "${stage}" ] || { [ "$2" = "${stage}" ] && [ "$4" = "$HOME/space here" ]; }; then
      "$actual" "$@" || exit 1
      tree="${stage === "move" ? "$5" : "$HOME/space here"}"
      admin=$("$actual" -C "$tree" rev-parse --absolute-git-dir)
      mv "$admin" "$admin-other"
      echo "gitdir: $admin-other" > "$tree/.git"
      exit 0
    fi`)
    run(["remove", path, sha, ref], /changed worktree/)
    assert.equal(existsSync(join(dir, "moved")), stage === "move")
    assert.ok(existsSync(path))
  })
}

test("a warning before prepare aborts deletion", () => {
  const { path, sha, ref, repo, run, git } = github()
  run(["remove", path, sha, ref])
  writeFileSync(join(dir, "early-warning"), "")
  run(["branch", ref, sha], /warned/)
  assert.equal(git(repo, "rev-parse", ref), sha)
})

for (const branch of [true, false]) {
  test(`keep old-only ${branch ? "branch" : "worktree"} reflog commits`, () => {
    const { path, sha, ref, repo, run, git } = github()
    if (branch) {
      run(["remove", path, sha, ref])
    } else {
      git(path, "checkout", "-q", "--detach")
    }
    const cwd = branch ? repo : path
    const name = branch ? ref : "HEAD"
    const old = git(
      cwd,
      "commit-tree",
      "HEAD^{tree}",
      "-p",
      "HEAD",
      "-m",
      "old"
    )
    git(cwd, "update-ref", name, old)
    git(cwd, "reflog", "expire", "--expire=all", name)
    git(cwd, "update-ref", name, sha)
    assert.equal(git(cwd, "reflog", "show", "--format=%H", name), sha)
    assert.equal(git(cwd, "rev-list", "--reflog", "--not", "--all"), old)
    for (const action of branch
      ? ["scan-branch", "branch"]
      : ["scan", "remove"]) {
      run(
        branch ? [action, ref, sha] : [action, path, sha, "detached"],
        /reflog history/
      )
    }
    assert.equal(git(cwd, "rev-parse", name), sha)
  })
}

test("refuse unreadable history and consult all reflogs without a loose log", () => {
  const { path, sha, ref, repo, run, git } = github()
  run(["remove", path, sha, ref])
  const file = join(repo, ".git/logs", ref)
  const branch = ["branch", ref, sha]
  const folder = join(repo, ".git/logs/refs/heads/feat")
  renameSync(folder, join(dir, "logs"))
  symlinkSync(join(dir, "logs"), folder)
  run(branch, /cannot verify reflog/)
  rmSync(folder)
  renameSync(join(dir, "logs"), folder)
  writeFileSync(file, "broken entry\n")
  run(branch, /invalid reflog/)
  writeFileSync(file, `${sha}\n`)
  run(branch, /invalid reflog/)
  truncateSync(file, 8 * 1024 * 1024 + 1)
  run(branch, /cannot verify reflog/)
  rmSync(file)
  symlinkSync(join(repo, ".git/logs/HEAD"), file)
  run(branch, /cannot verify reflog/)
  rmSync(file)
  git(repo, "commit", "-qm", "local", "--allow-empty")
  git(repo, "update-ref", "HEAD", sha)
  run(branch, /reflog history/)
  assert.equal(git(repo, "rev-parse", ref), sha)
}, 20000)

test("accept fully expired worktree and branch reflogs", () => {
  const { path, sha, ref, repo, run, git } = github()
  git(path, "reflog", "expire", "--expire=all", "HEAD")
  run(["scan", path, sha, ref])
  run(["remove", path, sha, ref])
  assert.ok(!existsSync(path))
  git(repo, "reflog", "expire", "--expire=all", ref)
  run(["scan-branch", ref, sha])
  run(["branch", ref, sha])
  assert.equal(git(repo, "branch", "--list", "feat/example"), "")
}, 20000)

test("keep a commit visible only as a new reflog tip", () => {
  const { path, sha, ref, repo, run, git } = github()
  run(["remove", path, sha, ref])
  const local = git(
    repo,
    "commit-tree",
    "HEAD^{tree}",
    "-p",
    "HEAD",
    "-m",
    "local"
  )
  git(repo, "update-ref", ref, local)
  git(repo, "update-ref", ref, sha)
  git(repo, "reflog", "delete", `${ref}@{0}`)
  assert.equal(git(repo, "rev-parse", ref), sha)
  run(["branch", ref, sha], /reflog history/)
  assert.equal(git(repo, "rev-list", "--reflog", "--not", "--all"), local)
})

test("keep a tracked edit hidden by cached Git file metadata", () => {
  const { path, repo, ref, sha, git, run } = fixture()
  git(repo, "config", "core.trustctime", "false")
  git(repo, "config", "core.checkStat", "minimal")
  const file = join(path, "tracked")
  const stamp = () => execFileSync("touch", ["-t", "202001010000", file])
  stamp()
  git(path, "update-index", "--refresh")
  writeFileSync(file, "other")
  stamp()
  assert.equal(git(path, "status", "--porcelain"), "")
  run(["remove", path, sha, ref], /tracked contents/)
  assert.equal(readFileSync(file, "utf8"), "other")
})

test("recheck reflog history under lock after a branch advances and resets", () => {
  const { repo, path, sha, ref, run, git } = github()
  run(["remove", path, sha, ref])
  const local = git(
    repo,
    "commit-tree",
    "HEAD^{tree}",
    "-p",
    "HEAD",
    "-m",
    "only"
  )
  writeFileSync(join(dir, "reset-tip"), local)
  run(["branch", ref, sha], /reflog history/)
  assert.equal(git(repo, "rev-parse", ref), sha)
  assert.equal(git(repo, "rev-list", "--reflog", "--not", "--all"), local)
})

test("compare executable bits, multiple buffers and literal symlink targets", () => {
  const { path, ref, git, run } = fixture()
  const file = join(path, "big\tfile")
  writeFileSync(file, Buffer.alloc(131073, 42), { mode: 0o755 })
  symlinkSync("absent", join(path, "link"))
  git(path, "add", ".")
  git(path, "commit", "-qm", "files")
  git(path, "push", "-q", "origin", "HEAD")
  const sha = git(path, "rev-parse", "HEAD")
  git(path, "config", "core.filemode", "false")
  chmodSync(file, 0o644)
  run(["remove", path, sha, ref], /tracked contents/)
  chmodSync(file, 0o755)
  run(["remove", path, sha, ref])
  assert.ok(!existsSync(path))
})

test("preserve a clean checkout with converted line endings", () => {
  const { path, ref, git, run } = fixture()
  writeFileSync(join(path, ".gitattributes"), "tracked text eol=crlf\n")
  writeFileSync(join(path, "tracked"), "hello\r\n")
  git(path, "add", ".")
  git(path, "commit", "-qm", "conversion")
  git(path, "push", "-q", "origin", "HEAD")
  const sha = git(path, "rev-parse", "HEAD")
  assert.equal(git(path, "status", "--porcelain"), "")
  run(["remove", path, sha, ref], /tracked contents/)
  assert.equal(readFileSync(join(path, "tracked"), "utf8"), "hello\r\n")
})

test("a checkout during locked history verification keeps the branch", () => {
  const { path, repo, sha, ref, run, git } = github()
  run(["remove", path, sha, ref])
  writeFileSync(join(dir, "switch"), "")
  run(["branch", ref, sha], /in use/)
  assert.equal(git(repo, "symbolic-ref", "HEAD"), ref)
  assert.equal(git(repo, "rev-parse", "HEAD"), sha)
})

test("remove SHA-256 worktrees with matching contents", () => {
  const { path, sha, ref, run } = fixture("sha256")
  assert.equal(sha.length, 64)
  run(["scan", path, sha, ref])
  run(["remove", path, sha, ref])
  assert.ok(!existsSync(path))
})

test("reject a FIFO before opening it", () => {
  const { path, sha, ref, run } = fixture()
  execFileSync("mkfifo", [join(path, "pipe")])
  run(["remove", path, sha, ref], /unexpected file type/)
  assert.ok(existsSync(join(path, "pipe")))
})

test("remove an empty submodule checkout but keep a populated one", () => {
  const { path, sha, ref, run, git, origin } = fixture()
  writeFileSync(
    join(path, ".gitmodules"),
    `[submodule "lib"]\n path = lib\n url = ${origin}\n`
  )
  git(path, "add", ".gitmodules")
  git(path, "update-index", "--add", "--cacheinfo", `160000,${sha},lib`)
  git(path, "commit", "-qm", "add submodule")
  git(path, "push", "-q", "origin", "HEAD")
  const tip = git(path, "rev-parse", "HEAD")
  const sub = join(path, "lib")
  mkdirSync(sub)
  run(["scan", path, tip, ref])
  const file = join(sub, "note")
  writeFileSync(file, "work")
  run(["remove", path, tip, ref], /populated submodule|uncommitted/)
  assert.equal(readFileSync(file, "utf8"), "work")
  rmSync(file)
  run(["remove", path, tip, ref])
  assert.ok(!existsSync(path))
}, 20000)

test("match decomposed filenames when Git precomposes Unicode", () => {
  const { path, repo, ref, run, git } = fixture()
  git(repo, "config", "core.precomposeunicode", "true")
  writeFileSync(join(path, "cafe\u0301"), "coffee")
  git(path, "add", ".")
  git(path, "commit", "-qm", "unicode")
  git(path, "push", "-q", "origin", "HEAD")
  const tip = git(path, "rev-parse", "HEAD")
  run(["remove", path, tip, ref])
  assert.ok(!existsSync(path))
})

test.skipIf(process.platform !== "darwin")(
  "reject ambiguous Unicode tree entries",
  () => {
    const { path, sha, ref, run, git } = fixture()
    const blob = git(path, "rev-parse", "HEAD:tracked")
    intercept(`if [ "$1" = ls-tree ]; then
    "$actual" "$@" || exit 1
    printf '100644 blob ${blob}\\tcafé\\000100644 blob ${blob}\\tcafe\u0301\\000'
    exit 0
  fi`)
    run(["remove", path, sha, ref], /ambiguous tracked filename/)
    assert.ok(existsSync(path))
  }
)

test("preview and removal preserve deinitialized submodule history", () => {
  const { path, sha, ref, run, git, origin } = fixture()
  writeFileSync(
    join(path, ".gitmodules"),
    `[submodule "lib"]\n path = lib\n url = ${origin}\n`
  )
  git(path, "add", ".gitmodules")
  git(path, "update-index", "--add", "--cacheinfo", `160000,${sha},lib`)
  git(path, "commit", "-qm", "add submodule")
  git(path, "push", "-q", "origin", "HEAD")
  const tip = git(path, "rev-parse", "HEAD")
  git(path, "-c", "protocol.file.allow=always", "submodule", "update", "--init")
  const sub = join(path, "lib")
  const admin = git(sub, "rev-parse", "--absolute-git-dir")
  git(
    sub,
    "-c",
    "user.name=Example",
    "-c",
    "user.email=example@example.org",
    "commit",
    "-qm",
    "local",
    "--allow-empty"
  )
  git(path, "submodule", "deinit", "-f", "lib")
  assert.deepEqual(readdirSync(sub), [])
  for (const action of ["scan", "remove"]) {
    run([action, path, tip, ref], /submodule metadata/)
    assert.ok(existsSync(admin))
  }
})

for (const reset of [false, true]) {
  test(`keep a detached amend during final hashing (reset ${reset})`, () => {
    const { path, sha, run, git } = fixture()
    git(path, "checkout", "-q", "--detach")
    intercept(`if [ "$1" = ls-tree ] && [ ! -d "$HOME/space here" ]; then
      "$actual" commit --amend -qm corrected || exit 1
      "$actual" rev-parse HEAD > "$HOME/amended"
      ${reset ? `"$actual" update-ref HEAD ${sha} || exit 1` : ""}
    fi`)
    run(
      ["remove", path, sha, "detached"],
      reset ? /reflog history/ : /changed worktree|metadata/
    )
    const amended = readFileSync(join(dir, "amended"), "utf8").trim()
    assert.notEqual(amended, sha)
    assert.ok(
      git(path, "reflog", "show", "--format=%H", "HEAD").includes(amended)
    )
  })
}

test("macOS filename keys normalize Unicode but require the same file", () => {
  const { path } = fixture()
  assert.equal(pathKey("cafe\u0301", "darwin"), pathKey("café", "darwin"))
  assert.notEqual(pathKey("cafe\u0301", "linux"), pathKey("café", "linux"))
  assert.throws(
    () => checkAlias(join(path, "tracked"), join(path, "sub/file")),
    /ambiguous tracked filename/
  )
})

test("refuse a filename that cannot be decoded", () => {
  const { path, sha, ref, run, git } = fixture()
  const blob = git(path, "rev-parse", "HEAD:tracked")
  intercept(`if [ "$1" = ls-tree ]; then
    printf '100644 blob ${blob}\\tbad\\377\\000'
    exit 0
  fi`)
  run(["remove", path, sha, ref], /cannot verify filename/)
  assert.ok(existsSync(path))
})

test("a process holding a subdirectory keeps the entire checkout", async () => {
  const { path, sha, ref, run } = fixture()
  const writer = Bun.spawn(["sleep", "60"], { cwd: join(path, "sub") })
  try {
    run(["scan", path, sha, ref], /in use/)
    run(["remove", path, sha, ref], /in use/)
    assert.ok(existsSync(path))
  } finally {
    writer.kill()
    await writer.exited
  }
})

test("preserve an ignored file written during final history verification", () => {
  const { path, sha, ref, run } = fixture()
  intercept(`if [ "$1" = rev-list ] && [ ! -d "$HOME/space here" ]; then
    echo unfinished > ignored
  fi`)
  run(["remove", path, sha, ref], /uncommitted/)
  assert.equal(readFileSync(join(path, "ignored"), "utf8"), "unfinished\n")
})

test("restore the checkout if its admin directory changes during final hashing", () => {
  const { path, sha, ref, run } = fixture()
  intercept(`if [ "$1" = ls-tree ] && [ ! -d "$HOME/space here" ]; then
    admin=$("$actual" rev-parse --absolute-git-dir)
    mv "$admin" "$admin-other" || exit 1
    echo "gitdir: $admin-other" > .git
  fi`)
  run(["remove", path, sha, ref], /changed worktree/)
  assert.ok(existsSync(join(path, "tracked")))
})

test("an open tracked file or Git metadata blocks removal", () => {
  const { path, sha, ref, run, git } = fixture()
  const admin = git(path, "rev-parse", "--absolute-git-dir")
  for (const file of [join(path, "tracked"), join(admin, "HEAD")]) {
    const fd = openSync(file, "r+")
    try {
      run(["remove", path, sha, ref], /in use/)
      assert.ok(existsSync(file))
    } finally {
      closeSync(fd)
    }
  }
}, 20000)

test("skip cleanup on incomplete, failed or noisy process scans", () => {
  const { path, sha, ref, run } = fixture()
  const actual = Bun.which("lsof")
  assert.ok(actual)
  for (const script of [
    "exit 0",
    "exit 1",
    `"${actual}" "$@"\nexit 2`,
    `echo incomplete >&2\nexec "${actual}" "$@"`
  ]) {
    writeFileSync(join(dir, "lsof"), `#!/bin/sh\n${script}\n`, { mode: 0o700 })
    run(["remove", path, sha, ref], /exclusive access unknown|lsof .*failed/)
    assert.ok(existsSync(path))
  }
}, 20000)

test("repeat the process check after moving and restore on uncertainty", () => {
  const { path, sha, ref, run } = fixture()
  const actual = Bun.which("lsof")
  assert.ok(actual)
  writeFileSync(
    join(dir, "lsof"),
    `#!/bin/sh
if [ ! -d "$HOME/space here" ]; then
  exit 1
fi
exec "${actual}" "$@"
`,
    { mode: 0o700 }
  )
  run(["remove", path, sha, ref], /exclusive access unknown/)
  assert.ok(existsSync(join(path, "tracked")))
}, 20000)

test("a silent git status failure never counts as a clean worktree", () => {
  const { path, sha, ref, run } = fixture()
  intercept(`for arg in "$@"; do
    if [ "$arg" = status ]; then exit 1; fi
  done`)
  run(["remove", path, sha, ref], /git .*failed or warned/)
  assert.ok(existsSync(join(path, "tracked")))
})
