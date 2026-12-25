// Run: bun run test (or bun test hooks/)

import { afterAll, beforeEach, describe, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { gitBlocks } from "./git-rules.ts"
import { walk } from "./shell.ts"

const HERE = dirname(fileURLToPath(import.meta.url))

const ROOT = mkdtempSync(join(tmpdir(), "git-rules-"))
afterAll(() => rmSync(ROOT, { recursive: true, force: true }))
const REPO = join(ROOT, "repo")
mkdirSync(join(REPO, "w"), { recursive: true })
spawnSync("git", ["init", "-q", REPO])

const check = (cmd: string, cwd = REPO) => walk(cmd, cwd, new Set(), gitBlocks)

const blocks = (cmds: string[]) => {
  for (const cmd of cmds) {
    test(`blocks: ${cmd}`, () => assert.ok(check(cmd), cmd))
  }
}
const allows = (cmds: string[]) => {
  for (const cmd of cmds) {
    test(`allows: ${cmd}`, () => assert.equal(check(cmd), undefined, cmd))
  }
}

describe("merge and pull", () => {
  allows(["git merge origin/main", "git pull", "git pull --no-rebase"])
})

describe("editors", () => {
  blocks([
    "git rebase -i main",
    "git rebase --interactive --autosquash main",
    "git rebase -ir main",
    "GIT_EDITOR=true git rebase -i main",
    "GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash main",
    "cd w && git rebase -i --autosquash origin/main",
    "git rebase --continue",
    "git rebase --edit-todo",
    "git rebase --autosquash main",
    "git commit",
    "git commit -a",
    "git commit --amend",
    "git commit -m x -e",
    "git commit -c HEAD",
    "git commit --fixup=amend:HEAD",
    "git commit --fixup reword:HEAD",
    "git commit --squash=HEAD",
    "git commit -t template.txt",
    "git cherry-pick --continue",
    "git cherry-pick -e abc",
    "git revert abc",
    "git revert --continue",
    "git tag -a v1",
    "git tag -s v1",
    'bash -c "git commit --amend"',
    "GIT_EDITOR=true; git commit",
    "/usr/bin/git commit",
    "/usr/bin/git rebase -i main",
    "/bin/bash -c 'git commit --amend'",
    "git tag -u KEY v1",
    "git tag --local-user=KEY v1",
    "git tag --sign v1",
    "git tag --annotate v1",
    "git tag -e v1",
    "git notes add",
    "git notes --ref x add HEAD",
    "git notes append",
    "git notes edit",
    "git notes add -m x -e",
    "git config -e",
    "git config --edit",
    "git config edit",
    "git add -e",
    "git branch --edit-description",
    "git merge --continue",
    "env - git commit",
    "env -S 'git commit'",
    "echo $'it\\'s' && git commit",
    "$'\\x67it' commit --amend",
    "$'\\147it' commit --amend",
    "$'\\u0067it' commit --amend",
    "env -iS 'git commit'",
    "env -uSSH_AUTH_SOCK git commit"
  ])
  allows([
    "GIT_SEQUENCE_EDITOR=true GIT_EDITOR=true git rebase -i --autosquash main",
    "export GIT_SEQUENCE_EDITOR=true GIT_EDITOR=true; git rebase -i main",
    "git -c sequence.editor=true -c core.editor=true rebase -i main",
    "env GIT_SEQUENCE_EDITOR=true GIT_EDITOR=true git rebase -i main",
    "GIT_EDITOR=true git rebase --continue",
    "git rebase --abort",
    "git rebase --skip",
    "git rebase main",
    "git rebase --onto origin/main abc topic",
    "git rebase -Xignore-space-change main",
    "git rebase -x 'bun test' main",
    "git commit -m x",
    "git commit -am x",
    "git commit -amx",
    "git commit -F msg.txt",
    "git commit --message=x",
    "git commit --amend --no-edit",
    "git commit --fixup=abc",
    "git commit --fixup abc",
    "git commit -C HEAD",
    "git commit -S -m x",
    "git commit -m '-e is a flag'",
    `git commit -m "$(cat <<'EOF'\nfix: x\nEOF\n)"`,
    "GIT_EDITOR=true git commit --amend",
    "GIT_EDITOR=true bash -c 'git commit'",
    "git cherry-pick abc",
    "git cherry-pick --abort",
    "git revert --no-edit abc",
    "git revert -n abc",
    "git tag v1",
    "git tag -a v1 -m x",
    "git tag -d v1",
    "git tag -m x -u KEY v1",
    "git commit -m $'fix: don\\'t crash'",
    "git notes add -m x",
    "git notes add -C abc",
    "git notes show",
    "git notes list",
    "git config --get core.editor",
    "git add -A",
    "git branch --show-current",
    "git merge --abort"
  ])
  test("allows with the editors already exported", () => {
    const exported = new Set(["GIT_EDITOR", "GIT_SEQUENCE_EDITOR"])
    for (const cmd of [
      "git rebase -i main",
      "git commit --amend",
      "git rebase --continue"
    ]) {
      assert.equal(walk(cmd, REPO, exported, gitBlocks), undefined, cmd)
    }
  })
})

describe("in any repo", () => {
  test("blocks wherever the command runs", () => {
    assert.ok(check(`git -C ${REPO} rebase -i main`, ROOT))
    assert.ok(check(`cd ${REPO} && git commit`, ROOT))
    assert.ok(check("git commit", HERE))
  })
})

describe("git add with reviewers' scratch", () => {
  const root = mkdtempSync(join(tmpdir(), "git-rules-"))
  const repo = join(root, "repo")
  const other = join(root, "other")
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  beforeEach(() => {
    rmSync(repo, { recursive: true, force: true })
    rmSync(other, { recursive: true, force: true })
    mkdirSync(join(repo, "pkg"), { recursive: true })
    for (const r of [repo, other]) {
      spawnSync("git", ["init", "-q", r])
    }
  })
  const scratch = () => {
    mkdirSync(join(repo, "pkg", "__review_tmp__", "logic"), { recursive: true })
    writeFileSync(join(repo, "pkg", "__review_tmp__", "logic", "a.test.ts"), "")
  }

  test("allows without scratch", () =>
    assert.equal(check("git add -A", repo), undefined))

  test("blocks root scratch even when Git quotes a filename", () => {
    const proof = join(repo, "__review_tmp__", "logic-Abcd1234")
    mkdirSync(proof, { recursive: true })
    writeFileSync(join(proof, "café\nproof.test.ts"), "")
    assert.match(check("git add -A", repo) ?? "", /__review_tmp__/)
  })

  test("blocks with scratch", () => {
    scratch()
    for (const [cmd, cwd] of [
      ["git add -A", repo],
      ["git add pkg/x.ts", join(repo, "pkg")],
      [`git -C ${repo} add .`, root],
      [`cd ${repo} && git add -A`, root],
      ["cd repo && git stage -A", root],
      [`bash -c 'cd ${repo} && git add -A'`, root],
      [`git -C ${other} -C ${repo} add .`, root],
      [`git -C ${root} -C repo add .`, "/"],
      ["git add -A && git commit -m $'fix: don\\'t crash'", repo]
    ]) {
      assert.match(check(cmd, cwd) ?? "", /__review_tmp__/, cmd)
    }
  })

  test("allows when the scratch is ignored", () => {
    scratch()
    writeFileSync(join(repo, ".gitignore"), "__review_tmp__/\n")
    assert.equal(check("git add -A", repo), undefined)
  })

  test("allows in a repo without scratch", () => {
    scratch()
    assert.equal(check("git add -A", other), undefined)
  })
})
