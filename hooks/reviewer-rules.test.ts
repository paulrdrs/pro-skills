// Run: bun run test (or bun test hooks/)
import { afterAll, describe, test } from "bun:test"
import assert from "node:assert/strict"
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

import {
  reviewerBlocks as blocks,
  patchTargets,
  reviewerArea,
  reviewerWriteBlocks as writeBlocks
} from "./reviewer-rules.ts"
import { type Command, walk } from "./shell.ts"

const reviewerBlocks = (cmd: Command) => blocks(cmd, "logic")
const reviewerWriteBlocks = (path: string) => writeBlocks(path, "logic")
const check = (cmd: string) => walk(cmd, "/w", new Set(), reviewerBlocks)

describe("what reviewers may run", () => {
  for (const cmd of [
    "git checkout HEAD~1 -- a.ts",
    "git switch -c x",
    "git commit -m x",
    "git stash",
    "git stash pop",
    "git reset --hard",
    "git restore a.ts",
    "git clean -fd",
    "git fetch origin",
    "git push",
    "git branch x",
    "git branch -D x",
    "git worktree add ../w",
    "git config user.name x",
    "git apply p.diff",
    "git diff --output=patch.diff",
    "git diff --ext-diff",
    "cd src && git checkout .",
    "bash -c 'git checkout .'",
    "gh pr view 1",
    "curl https://example.com",
    "yarn",
    "yarn add left-pad",
    "npm ci",
    "pnpm install",
    "bun install",
    "bun add left-pad",
    "bun x some-tool",
    "npx left-pad",
    "npx -p left-pad x",
    "pnpx left-pad",
    "bunx left-pad",
    "npm exec left-pad",
    "npm x left-pad",
    "yarn dlx left-pad",
    "git -c core.fsmonitor='touch x' status",
    "git -c diff.external=x diff",
    "git --config-env=diff.external=X diff",
    "git --exec-path=/x log",
    "GIT_EXTERNAL_DIFF=x git diff",
    "GIT_CONFIG_COUNT=1 git log",
    "GIT_ASKPASS=x git log",
    "GIT_SSH_COMMAND=x git diff",
    "export GIT_EXTERNAL_DIFF='touch x'; git diff",
    "GIT_EXTERNAL_DIFF=x; export GIT_EXTERNAL_DIFF; git diff",
    "GIT_EXTERNAL_DIFF=x bash -c 'git diff'",
    "declare -x GIT_EXTERNAL_DIFF=x; git diff",
    "typeset -rx GIT_EXTERNAL_DIFF=x; git diff",
    "set -a; GIT_EXTERNAL_DIFF=x; git diff",
    "set -o allexport; GIT_EXTERNAL_DIFF=x; git diff",
    "set -a; (GIT_EXTERNAL_DIFF=x; git diff)",
    "command export GIT_EXTERNAL_DIFF=x; git diff",
    "builtin declare -x GIT_EXTERNAL_DIFF=x; git diff",
    "if true; then export GIT_EXTERNAL_DIFF=x; fi; git diff",
    "{ export GIT_EXTERNAL_DIFF=x; }; git diff",
    "for i in 1; do export GIT_EXTERNAL_DIFF=x; done; git diff",
    "if true; then declare -x GIT_EXTERNAL_DIFF=x; fi; git diff",
    "if true; then set -a; fi; GIT_EXTERNAL_DIFF=x; git diff",
    "set -a; if true; then GIT_EXTERNAL_DIFF=x; fi; git diff",
    "find . -exec bash -c 'git push' \\;",
    "npm init foo",
    "npm create vite",
    "bun create vite",
    "pnpm create vite",
    "yarn create vite",
    "pip install pytest",
    "pip3 install -e .",
    "uv sync",
    "uv add httpx",
    "uv pip install pytest",
    "uv tool install ruff",
    "uvx ruff check",
    "pipx run black",
    "poetry install",
    "cargo install ripgrep",
    "go install example.com/x@latest",
    "go get example.com/x",
    "gem install rake",
    "bundle install",
    "composer require x/y",
    "brew install jq",
    "python3 -m pip install pytest",
    "python -m pip install -e .",
    "pip3.12 install pytest",
    "uv run pip install requests",
    "poetry run pip install x",
    "uv --directory sub pip install requests",
    "pip --index-url http://x install foo",
    "go mod download",
    "go mod tidy",
    "cargo fetch",
    "python -mpip install x",
    "python3 -Im pip install x",
    "python3 -X dev -m pip install x",
    "uv run --with requests pytest",
    "uv run --with=requests pytest",
    "uv run --with-requirements r.txt pytest",
    "git grep -O foo",
    "git grep --open-files-in-pager foo",
    "nice git push",
    "sudo -u x git push",
    "echo main | xargs git push",
    "timeout --signal KILL 5 git push"
  ]) {
    test(`blocks: ${cmd}`, () => assert.ok(check(cmd), cmd))
  }
  for (const cmd of [
    "git log --oneline main..HEAD",
    "git show abc:src/a.ts",
    "git diff --stat main..HEAD",
    "git diff --output-indicator-new=+ main",
    "git -C /w status",
    "git grep -n foo",
    "git blame a.ts",
    "git rev-parse HEAD",
    "git merge-base HEAD main",
    "git range-diff a..b c..d",
    "git stash list",
    "git worktree list",
    "git config --get user.name",
    "git branch --show-current",
    "git remote -v",
    "bun test __review_tmp__/logic/a.test.ts",
    "bun test src/a.test.ts -t 'keeps the order'",
    "bun run typecheck",
    "pnpm vitest related src/a.ts",
    "bun",
    "bun --version",
    "yarn --version",
    "git --no-pager log",
    "constructor foo",
    "toString",
    "uv run pytest tests/test_a.py",
    "uv pip list",
    "poetry run pytest tests/test_a.py",
    "pip list",
    "cargo test parser",
    "go test ./pkg/...",
    "env -i git status",
    "python3 -m pytest tests/test_a.py",
    "python -m pip list",
    "uv run --directory sub pytest",
    "python3 -c 'import pip' install",
    "python3 -mpytest tests/test_a.py",
    "env -uSHELL git status",
    "declare GIT_EXTERNAL_DIFF=x; git diff",
    "set -a; set +a; GIT_EXTERNAL_DIFF=x; git diff",
    "(set -a; X=1); GIT_EXTERNAL_DIFF=x; git diff",
    "set -o allexport; set +o allexport; GIT_EXTERNAL_DIFF=x; git diff",
    "set -a; bash -c 'GIT_EXTERNAL_DIFF=x; git diff'",
    "set -a; find . -name x -exec sh -c 'GIT_EXTERNAL_DIFF=x; git diff' \\;"
  ]) {
    test(`allows: ${cmd}`, () => assert.equal(check(cmd), undefined, cmd))
  }
})

describe("what reviewers may write from the shell", () => {
  const repo = mkdtempSync(join(tmpdir(), "checkout-"))
  afterAll(() => rmSync(repo, { recursive: true, force: true }))
  mkdirSync(join(repo, "__review_tmp__/logic-1234abcd"), { recursive: true })
  const check = (cmd: string) => walk(cmd, repo, new Set(), reviewerBlocks)
  for (const edit of [
    "chmod -x",
    "chmod -R -w",
    "chmod -- -wx",
    "chmod u+x",
    "chmod --reference=example",
    "sed -i -e's/a/b/'",
    "sed -i -fchanges.sed",
    "sed -i -ne's/a/b/p'",
    "sed -E -i 's/a/b/'",
    "perl -pi -e's/a/b/'",
    "perl -pi -E's/a/b/'",
    "perl -pi -E 's/a/b/'"
  ]) {
    test(`checks the file operand of ${edit}`, () => {
      assert.ok(check(`${edit} src/a.ts`))
      assert.equal(
        check(`${edit} __review_tmp__/logic-1234abcd/a.ts`),
        undefined
      )
    })
  }
  for (const cmd of [
    "bash -c 'printf changed' > src/a.ts",
    "bash -c 'true' >> src/a.ts",
    "eval 'echo ok' >| src/a.ts",
    "export X=1 > src/a.ts",
    "cd /tmp > src/a.ts",
    "cp /tmp/source src/a.ts 2>/dev/null",
    "cp -t src /tmp/x",
    "cp --target-directory=src /tmp/x",
    "cp -tsrc /tmp/x",
    "echo '>' src/a.ts > /tmp/log",
    "bun test src/a.test.ts > /tmp/run.log 2>&1",
    `bun test > ${join(tmpdir(), "run.log")}`,
    "cat src/a.ts | tee /tmp/a.ts",
    "find __review_tmp__ -delete",
    "rm -rf __review_tmp__/logic-1234abcd",
    "mv __review_tmp__/logic-1234abcd __review_tmp__/logic-1234abcd/old",
    "touch __review_tmp__/logic-1234abcd",
    "rm /dev/stderr",
    "cp src/a.ts __review_tmp__/logic-missing0/",
    "env -C /tmp rm a.ts",
    "rg '>' src > result.log",
    "(cd __review_tmp__/logic-1234abcd && cat fixture); touch src/a.ts",
    "echo $(cd /tmp); touch src/a.ts",
    "echo `cd /tmp`; touch src/a.ts",
    "rm src/a.ts",
    "rm -rf __review_tmp__/logic-1234abcd/../src",
    "mv src/a.ts __review_tmp__/logic-1234abcd/a.ts",
    "cp __review_tmp__/logic-1234abcd/a.ts src/a.ts",
    "touch src/new.ts",
    "echo x > src/a.ts",
    "echo x >> README.md",
    "bun test 2> log.txt",
    "echo value > 1",
    "cat a | tee src/a.ts",
    "sed -i '' 's/a/b/' src/a.ts",
    "sed -i -e 's/a/b/' src/a.ts",
    "perl -pi -e 's/a/b/' src/a.ts",
    "cd src && rm a.ts",
    "cd __review_tmp__/logic-1234abcd && builtin cd ../src && rm a.ts",
    "cd __review_tmp__/logic-1234abcd; if true; then cd ../src; fi; rm a.ts",
    "unlink src/a.ts",
    "shred src/a.ts",
    "dd if=/dev/zero of=src/a.ts",
    "patch -p1 < fix.diff",
    "patch src/a.ts fix.diff",
    "find . -delete",
    "find src -name '*.snap' -delete",
    "find . -name x -exec rm {} \\;",
    "find src -execdir rm {} +",
    "xargs rm",
    "ls | xargs -n 1 rm",
    "sudo rm src/a.ts",
    "nice -n 5 rm src/a.ts",
    "timeout --signal KILL 5 rm src/a.ts",
    "env -C src rm a.ts",
    "env - rm -rf src",
    "env -S 'rm -rf src'",
    "env --split-string='rm -rf src'",
    "echo $'it\\'s'; rm src/a.ts",
    "rm $'__review_tmp__/logic-1234abcd/\\x2e\\x2e/src/a.ts'",
    "rm $'__review_tmp__/logic-1234abcd/\\056\\056/src/a.ts'",
    "env -iS 'rm -rf src'",
    "env -uSHELL rm -rf src",
    "env -iuSHELL rm -rf src",
    "bun test &> src/x",
    "echo x >& src/a.ts",
    "echo x <> src/a.ts",
    "find . -name x -exec sh -c 'rm src/a.ts' \\;",
    "find . -fprint src/list.txt",
    "find . -fprintf src/list.txt '%p'",
    "find . -fprint0 src/list.txt",
    "find . -fls src/list.txt"
  ]) {
    test(`blocks: ${cmd}`, () => assert.ok(check(cmd), cmd))
  }
  for (const cmd of [
    "rg '>' src",
    'rg ">>" src',
    "rg \\> src",
    "bash -c 'echo ok' > __review_tmp__/logic-1234abcd/log",
    "(cd __review_tmp__/logic-1234abcd && touch sample); git status",
    "mkdir -p __review_tmp__/logic-1234abcd/sub",
    "cp src/a.ts __review_tmp__/logic-1234abcd/a.ts",
    "cp src/a.ts __review_tmp__/logic-1234abcd/",
    "cp -t __review_tmp__/logic-1234abcd src/a.ts",
    "cd __review_tmp__/logic-1234abcd && patch -p1 < fix.diff",
    "bun test src/a.test.ts | tee /dev/stderr",
    "dd if=a of=/dev/null",
    "rm -rf __review_tmp__/logic-1234abcd/old",
    "touch __review_tmp__/logic-1234abcd/a.test.ts",
    "echo x > __review_tmp__/logic-1234abcd/notes.txt",
    "bun test 2>/dev/null",
    "sed -i '' 's/a/b/' __review_tmp__/logic-1234abcd/a.ts",
    "sed -n 1,20p src/a.ts",
    "find . -name '*.ts' -exec grep -n foo {} +",
    "cd __review_tmp__/logic-1234abcd/sub && patch -p1 < fix.diff",
    "patch --dry-run -p1 < fix.diff",
    "cp -t __review_tmp__/logic-1234abcd/sub src/a.ts",
    "dd if=src/a.ts of=__review_tmp__/logic-1234abcd/a.bin",
    "bun test 2> /dev/stderr",
    "cp -t__review_tmp__/logic-1234abcd/sub src/a.ts",
    "bun test &> __review_tmp__/logic-1234abcd/log",
    "rm -rf __review_tmp__/logic-1234abcd/x 2>/dev/null",
    "sudo -D __review_tmp__/logic-1234abcd rm a.ts",
    "find . -name x -exec sh -c 'cat \"$1\"' _ {} \\;",
    "find . -fprint __review_tmp__/logic-1234abcd/list.txt"
  ]) {
    test(`allows: ${cmd}`, () => assert.equal(check(cmd), undefined, cmd))
  }
})

describe("who counts as a reviewer", () => {
  test("names the agents", () => {
    for (const name of [
      "pro:reviewer-logic",
      "pro:reviewer-tests",
      "pro_reviewer_logic"
    ]) {
      assert.ok(reviewerArea(name), name)
    }
    for (const name of [
      undefined,
      "",
      "Explore",
      "pro:other",
      "code-reviewer",
      "reviewer-docs",
      "default",
      "pro_other"
    ]) {
      assert.ok(!reviewerArea(name), name)
    }
  })
})

test("git variables the session already exports don't block reviewers", () => {
  const session = new Set(["GIT_ASKPASS", "GIT_EXTERNAL_DIFF"])
  assert.equal(walk("git log", "/w", session, reviewerBlocks), undefined)
  assert.ok(walk("GIT_ASKPASS=x git log", "/w", session, reviewerBlocks))
})

describe("package runners", () => {
  const root = mkdtempSync(join(tmpdir(), "reviewer-rules-"))
  mkdirSync(join(root, "node_modules", ".bin"), { recursive: true })
  mkdirSync(join(root, "pkg"))
  writeFileSync(join(root, "node_modules", ".bin", "vitest"), "")
  const run = (cmd: string, cwd = root) =>
    walk(cmd, cwd, new Set(), reviewerBlocks)
  test("run a binary the repo installed", () => {
    for (const cmd of [
      "npx vitest run src/a.test.ts",
      "bunx vitest run",
      "bun x vitest",
      "npm exec vitest"
    ]) {
      assert.equal(run(cmd), undefined, cmd)
      assert.equal(run(cmd, join(root, "pkg")), undefined, cmd)
    }
  })
  test("not one they'd download", () => {
    for (const cmd of ["npx left-pad", "npx vitest@3 run", "npx -p vitest x"]) {
      assert.ok(run(cmd), cmd)
    }
    rmSync(root, { recursive: true, force: true })
  })
})

describe("where reviewers may write", () => {
  test("blocks hard links and writes through a pre-existing hard link", () => {
    const root = mkdtempSync(join(tmpdir(), "reviewer-links-"))
    try {
      const scratch = "__review_tmp__/logic-1234abcd"
      const copy = `${scratch}/copy.ts`
      const run = (cmd: string) => walk(cmd, root, new Set(), reviewerBlocks)
      mkdirSync(join(root, scratch), { recursive: true })
      writeFileSync(join(root, "fixture.ts"), "original")
      assert.equal(run(`cp fixture.ts ${copy}`), undefined)
      for (const cmd of ["ln", "link", "cp -al", "cp --link"]) {
        assert.ok(run(`${cmd} fixture.ts ${copy}`), cmd)
      }

      linkSync(join(root, "fixture.ts"), join(root, copy))
      assert.ok(reviewerWriteBlocks(join(root, copy)))
      assert.ok(run(`echo changed > ${copy}`))
      assert.ok(run(`cp fixture.ts ${copy}`))
      assert.equal(run(`echo ok > ${scratch}/other.ts`), undefined)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("requires an existing scratch directory in the reviewer's area", () => {
    const repo = mkdtempSync(join(tmpdir(), "checkout-"))
    try {
      const parent = join(repo, "__review_tmp__")
      mkdirSync(parent)
      const scratch = mkdtempSync(join(parent, "logic-AB"))
      const target = join(scratch, "sub", "proof.ts")
      assert.equal(reviewerWriteBlocks(target), undefined)
      assert.ok(writeBlocks(target, "ui"))
      for (const path of [
        scratch,
        join(parent, "logic", "test.ts"),
        join(parent, "logic-99999999", "test.ts"),
        join(scratch, "..", "other.ts"),
        join(repo, "src", "index.ts"),
        "/tmp/log.txt",
        "/private/tmp/claude/x.txt",
        "/private/var/folders/a.ts",
        "/var/folders/a.ts"
      ]) {
        assert.ok(reviewerWriteBlocks(path), path)
      }
      symlinkSync(scratch, join(parent, "logic-00000000"))
      assert.ok(reviewerWriteBlocks(join(parent, "logic-00000000", "file")))
      const other = join(repo, "other")
      mkdirSync(other)
      symlinkSync(parent, join(other, "__review_tmp__"))
      assert.ok(reviewerWriteBlocks(join(other, relative(repo, target))))
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })
  test("not through a link out of the scratch folder", () => {
    const root = mkdtempSync(join(tmpdir(), "reviewer-rules-"))
    try {
      const outside = dirname(fileURLToPath(import.meta.url))
      mkdirSync(join(root, "__review_tmp__/logic-1234abcd"), {
        recursive: true
      })
      symlinkSync(outside, join(root, "__review_tmp__/logic-1234abcd", "out"))
      assert.ok(
        walk(
          "cp src/out __review_tmp__/logic-1234abcd/",
          root,
          new Set(),
          reviewerBlocks
        )
      )
      const path = "__review_tmp__/logic-1234abcd/out/../file"
      assert.ok(reviewerWriteBlocks(`${root}/${path}`))
      for (const command of [
        `touch ${path}`,
        `echo x > ${path}`,
        `env -C ${path} touch a`
      ]) {
        assert.ok(walk(command, root, new Set(), reviewerBlocks), command)
      }
      assert.ok(
        reviewerWriteBlocks(
          join(root, "__review_tmp__/logic-1234abcd", "out", "a.ts")
        )
      )
      assert.ok(
        walk(
          "rm __review_tmp__/logic-1234abcd/out/a.ts",
          root,
          new Set(),
          reviewerBlocks
        )
      )
      assert.equal(
        reviewerWriteBlocks(
          join(root, "__review_tmp__/logic-1234abcd", "a.ts")
        ),
        undefined
      )
      // A chain of links, and a relative link that climbs out of the scratch folder.
      symlinkSync("b", join(root, "__review_tmp__/logic-1234abcd", "a"))
      symlinkSync(
        join(outside, "x.ts"),
        join(root, "__review_tmp__/logic-1234abcd", "b")
      )
      assert.ok(
        reviewerWriteBlocks(join(root, "__review_tmp__/logic-1234abcd", "a"))
      )
      mkdirSync(join(root, "__review_tmp__/logic-1234abcd", "d"))
      symlinkSync(
        relative(join(root, "__review_tmp__/logic-1234abcd", "d"), outside),
        join(root, "__review_tmp__/logic-1234abcd", "d", "up")
      )
      assert.ok(
        reviewerWriteBlocks(
          join(root, "__review_tmp__/logic-1234abcd", "d", "up", "a.ts")
        )
      )
      // A link whose target doesn't exist yet: writing it would create the target.
      symlinkSync(
        join(outside, "new.ts"),
        join(root, "__review_tmp__/logic-1234abcd", "new")
      )
      assert.ok(
        reviewerWriteBlocks(join(root, "__review_tmp__/logic-1234abcd", "new"))
      )
      assert.ok(
        walk(
          "echo x > __review_tmp__/logic-1234abcd/new",
          root,
          new Set(),
          reviewerBlocks
        )
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe("what a Codex patch changes", () => {
  test("every file it adds, updates, deletes or moves to", () => {
    const patch = [
      "*** Begin Patch",
      "*** Add File: __review_tmp__/logic/a.test.ts",
      "+test",
      "*** Update File: src/a.ts",
      "*** Move to: src/b.ts",
      "@@",
      "-old",
      "+new",
      "*** Delete File: src/c.ts",
      "*** End Patch"
    ].join("\n")
    assert.deepEqual(patchTargets(patch), [
      "__review_tmp__/logic/a.test.ts",
      "src/a.ts",
      "src/b.ts",
      "src/c.ts"
    ])
  })
  test("ignores patch content that only looks like a header", () => {
    assert.deepEqual(patchTargets("+*** Add File: x"), [])
  })
})
