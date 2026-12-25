// Run: bun run test (or bun test skills/)
import { describe, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  commentableLines,
  longParagraphs,
  payloadFor,
  verdictFor
} from "./review.ts"

test("the static review commands read the pinned diff without checking out the PR", () => {
  const skill = readFileSync(join(import.meta.dir, "SKILL.md"), "utf8")
  const commands = skill.match(/\x60{3}bash\n([\s\S]*?)\n\s*\x60{3}/)?.[1]
  assert.ok(commands)
  const cwd = mkdtempSync(join(tmpdir(), "peer-static-"))
  try {
    const env = {
      PATH: process.env.PATH,
      HOME: cwd,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Sam",
      GIT_AUTHOR_EMAIL: "sam@example.com",
      GIT_COMMITTER_NAME: "Sam",
      GIT_COMMITTER_EMAIL: "sam@example.com"
    }
    const git = (...args: string[]) => {
      const r = spawnSync("git", args, { cwd, env, encoding: "utf8" })
      assert.equal(r.status, 0, r.stderr)
      return r.stdout.trim()
    }
    git("init", "-q", "-b", "main")
    git("remote", "add", "origin", ".")
    git("config", "diff.noprefix", "true")
    git("config", "diff.relative", "true")
    git("config", "diff.context", "0")
    git("config", "diff.interHunkContext", "10")
    git("config", "diff.ignoreSubmodules", "all")
    git("config", "diff.submodule", "log")
    const subdir = join(cwd, "nested")
    mkdirSync(subdir)
    const example = (value: string) =>
      [
        value,
        ...Array.from({ length: 10 }, (_, n) => String(n)),
        value,
        ""
      ].join("\n")
    writeFileSync(join(cwd, "example"), example("old"))
    git("add", "example")
    git("commit", "-qm", "base")
    const fork = git("rev-parse", "HEAD")
    git("update-index", "--add", "--cacheinfo", `160000,${fork},lib`)
    writeFileSync(join(cwd, "example"), example("on the PR"))
    git("add", "example")
    git("commit", "-qm", "change")
    const head = git("rev-parse", "HEAD")
    git("update-ref", "refs/pull/42/head", head)
    git("switch", "--detach", fork)
    writeFileSync(join(cwd, "base-only"), "later change on main\n")
    git("add", "base-only")
    git("commit", "-qm", "advance base")
    const base_sha = git("rev-parse", "HEAD")
    writeFileSync(join(cwd, "example"), "local edit")
    const review = (head_sha: string) =>
      spawnSync("bash", ["-c", commands], {
        cwd: subdir,
        env: { ...env, base_sha, head_sha, n: "42" },
        encoding: "utf8"
      })
    const ok = review(head)
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /\+on the PR/)
    assert.ok(ok.stdout.includes(`+Subproject commit ${fork}`))
    const anchors = commentableLines(ok.stdout)
    assert.deepEqual(
      [...(anchors.get("example") ?? [])],
      [1, 2, 3, 4, 9, 10, 11, 12]
    )
    assert.doesNotMatch(ok.stdout, /base-only|later change on main/)
    const moved = review(base_sha)
    assert.notEqual(moved.status, 0)
    assert.equal(moved.stdout, "")
    assert.equal(git("rev-parse", "HEAD"), base_sha)
    assert.equal(
      git("worktree", "list", "--porcelain").match(/^worktree /gm)?.length,
      1
    )
    assert.equal(readFileSync(join(cwd, "example"), "utf8"), "local edit")
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test("the documented CLI checks and posts to the approved host across shells", () => {
  const doc = readFileSync(
    join(import.meta.dir, "references/github-cli.md"),
    "utf8"
  )
  const blocks = Array.from(
    doc.matchAll(/\x60{3}sh\n([\s\S]*?)\n\x60{3}/g),
    (m) => m[1]
  )
  assert.equal(blocks.length, 3)
  const cwd = mkdtempSync(join(tmpdir(), "peer-cli-"))
  try {
    // No network access or real CLI. A fresh shell runs each block.
    const run = (block: string, extra = {}) => {
      writeFileSync(join(cwd, "calls"), "")
      const result = spawnSync(
        "/bin/sh",
        [
          "-c",
          `
gh() {
  echo "$*" >> calls
  case "$1 $2" in
    "api --hostname") if [ "$4" = user ]; then echo sam; fi ;;
    "pr view") echo "base head"; return "$view_status" ;;
  esac
}
${block}`
        ],
        {
          cwd,
          encoding: "utf8",
          env: {
            PATH: cwd,
            GH_HOST: "github.com",
            host: "git.example.org",
            account: "sam",
            repo: "team/demo",
            n: "42",
            id: "9",
            base_sha: "base",
            head_sha: "head",
            view_status: "0",
            ...extra
          }
        }
      )
      return { result, calls: readFileSync(join(cwd, "calls"), "utf8") }
    }
    for (const [i, block] of blocks.entries()) {
      const { result, calls } = run(block)
      assert.equal(result.status, 0, result.stderr)
      assert.equal(calls.match(/\bPOST\b/g)?.length ?? 0, i === 1 ? 1 : 0)
      for (const line of calls.trim().split("\n")) {
        assert.match(
          line,
          /^(api --hostname git\.example\.org |pr (view|diff) 42 --repo git\.example\.org\/team\/demo )/
        )
      }
      assert.match(
        calls,
        [
          /pr diff 42/,
          /-X POST repos\/team\/demo\/pulls\/42\/reviews /,
          /reviews\/9\/comments /
        ][i]
      )
    }
    for (const extra of [
      { host: "" },
      { account: "other" },
      { head_sha: "stale" },
      { base_sha: "stale" },
      { view_status: "1" }
    ]) {
      const { result, calls } = run(blocks[1], extra)
      assert.notEqual(result.status, 0)
      assert.doesNotMatch(calls, /POST/)
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

const DIFF = `diff --git a/src/changed.ts b/src/changed.ts
index 1111111..2222222 100644
--- a/src/changed.ts
+++ b/src/changed.ts
@@ -10,3 +10,4 @@ export const a = 1;
 context ten
-removed eleven
+added eleven
+added twelve
 context thirteen
@@ -40,2 +41,2 @@ export const b = 2;
 context forty-one
-removed
+added forty-two
diff --git a/src/new.ts b/src/new.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/src/new.ts
@@ -0,0 +1,2 @@
+one
+two
diff --git a/src/gone.ts b/src/gone.ts
deleted file mode 100644
index 4444444..0000000
--- a/src/gone.ts
+++ /dev/null
@@ -1,1 +0,0 @@
-gone
`

describe("commentableLines", () => {
  test("decodes Git path bytes, escapes and space delimiters without trimming filenames", () => {
    for (const [header, path] of [
      ["b/two words.md\t", "two words.md"],
      ["b/trailing \t", "trailing "],
      ['"b/caf\\303\\251.md"', "café.md"],
      ['"b/a\\tb\\"c\\\\d"', 'a\tb"c\\d'],
      ['"b/é\\ttest"', "é\ttest"],
      ['"b/\\a\\b\\n\\v\\f\\r.md"', "\x07\b\n\v\f\r.md"]
    ]) {
      const parsed = commentableLines(
        `--- /dev/null\n+++ ${header}\n@@ -0,0 +1 @@\n+ok\n`
      )
      assert.equal(verdictFor(parsed, { path, line: 1 }), "ok", header)
    }
  })
  const lines = commentableLines(DIFF)

  test("counts new-side lines across hunks, skipping removed ones", () => {
    assert.deepEqual(
      [...(lines.get("src/changed.ts") ?? [])],
      [10, 11, 12, 13, 41, 42]
    )
  })
  test("adjacent removed and added lines can look like a file header inside a hunk", () => {
    const parsed = commentableLines(`--- a/x
+++ b/x
@@ -1,2 +1,2 @@
--- a/old
+++ b/new
 context
diff --git a/y b/y
--- a/y
+++ b/y
@@ -1 +1 @@
-old
+new`)
    assert.deepEqual(
      parsed,
      new Map([
        ["x", new Set([1, 2])],
        ["y", new Set([1])]
      ])
    )
  })
  test("a `+++ ` line is a file header only right after a `--- ` line", () => {
    const parsed = commentableLines(
      "diff --git a/x b/x\n+++ b/x\n@@ -1 +1 @@\n+new\n"
    )
    assert.deepEqual([...parsed.keys()], [])
  })
  test("a new file's lines start at 1", () => {
    assert.deepEqual([...(lines.get("src/new.ts") ?? [])], [1, 2])
  })
  test("a deleted file has nothing to comment on", () => {
    assert.equal(lines.has("src/gone.ts"), false)
    assert.equal(lines.has("/dev/null"), false)
  })
  test("an added line that reads `++ b/...` inside a hunk is content", () => {
    const diff =
      "--- a/x.md\n+++ b/x.md\n@@ -1,1 +1,2 @@\n context\n+++ b/looks-like-a-header\n"
    const parsed = commentableLines(diff)
    assert.deepEqual([...parsed.keys()], ["x.md"])
    assert.deepEqual([...(parsed.get("x.md") ?? [])], [1, 2])
  })
})

describe("verdictFor", () => {
  const lines = commentableLines(DIFF)

  test("a line inside a hunk is ok", () => {
    assert.equal(verdictFor(lines, { path: "src/changed.ts", line: 12 }), "ok")
  })
  test("a line between hunks, or a file the diff doesn't touch, isn't", () => {
    assert.equal(
      verdictFor(lines, { path: "src/changed.ts", line: 20 }),
      "line outside the diff's hunks"
    )
    assert.equal(
      verdictFor(lines, { path: "src/other.ts", line: 1 }),
      "file not in the diff"
    )
  })
})

describe("longParagraphs", () => {
  const words = (n: number) =>
    Array.from({ length: n }, (_, i) => `w${i}`).join(" ")

  test("short paragraphs pass, however many there are", () => {
    assert.deepEqual(
      longParagraphs(`${words(40)}\n\n${words(30)}\n\n${words(12)}`),
      []
    )
  })
  test("reports each paragraph over 40 words, wrapped lines counted together", () => {
    const wrapped = `${words(25)}\n${words(20)}`
    assert.deepEqual(
      longParagraphs(`${words(10)}\n\n${wrapped}\n\n${words(41)}`),
      [45, 41]
    )
  })
})

describe("payloadFor", () => {
  const drafts = [
    { path: "src/changed.ts", line: 12, body: "small one: …" },
    { path: "src/new.ts", line: 2, body: "another" }
  ]

  test("every draft becomes an inline comment on the new side, with no review body", () => {
    const review = payloadFor(drafts, "abc123", "APPROVE")
    assert.deepEqual(review, {
      commit_id: "abc123",
      event: "APPROVE",
      comments: [
        {
          path: "src/changed.ts",
          line: 12,
          side: "RIGHT",
          body: "small one: …"
        },
        { path: "src/new.ts", line: 2, side: "RIGHT", body: "another" }
      ]
    })
    assert.equal("body" in review, false)
  })
  for (const event of ["COMMENT", "REQUEST_CHANGES"]) {
    test(`${event} requires a body and keeps the findings inline`, () => {
      for (const missing of [undefined, "  "]) {
        assert.throws(
          () => payloadFor(drafts, "abc123", event, missing),
          /non-empty review body/
        )
      }
      const review = payloadFor(drafts, "abc123", event, "One concern.\n")
      assert.equal(review.body, "One concern.")
      assert.equal(review.comments[0].body, drafts[0].body)
    })
  }
  test("refuses an unknown event", () => {
    assert.throws(
      () => payloadFor(drafts, "abc123", "MERGE"),
      /event must be one of/
    )
  })
})

describe("review CLI", () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dir, "review.ts"), ...args], {
      encoding: "utf8"
    })
  test("check distinguishes warnings from invalid anchors", () => {
    const dir = mkdtempSync(join(tmpdir(), "review-check-"))
    try {
      const diff = join(dir, "pr.diff")
      const drafts = join(dir, "drafts.json")
      writeFileSync(diff, DIFF)
      const valid = { path: "src/new.ts", line: 1, body: "word ".repeat(41) }
      writeFileSync(drafts, JSON.stringify([valid]))
      const warning = run("check", diff, drafts)
      assert.equal(warning.status, 0, warning.stderr)
      assert.match(
        warning.stdout,
        /src\/new.ts:1 {2}ok.*warning: paragraph of 41 words/
      )
      writeFileSync(drafts, JSON.stringify([{ ...valid, line: 9 }, valid]))
      const invalid = run("check", diff, drafts)
      assert.equal(invalid.status, 1)
      assert.match(invalid.stdout, /src\/new.ts:9 {2}line outside/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  test("payload reads the summary file and rejects missing inputs", () => {
    const dir = mkdtempSync(join(tmpdir(), "review-payload-"))
    try {
      const drafts = join(dir, "drafts.json")
      const summary = join(dir, "body.txt")
      writeFileSync(drafts, "[]")
      writeFileSync(summary, "Review summary\n")
      const args = ["payload", drafts, "abc", "COMMENT"]
      const result = run(...args, summary)
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(JSON.parse(result.stdout), {
        commit_id: "abc",
        event: "COMMENT",
        body: "Review summary",
        comments: []
      })
      const missing = run(...args)
      assert.equal(missing.status, 2)
      assert.match(missing.stderr, /non-empty review body/)
      assert.equal(run("payload").status, 2)
      const bare = run()
      assert.equal(bare.status, 2)
      assert.match(bare.stderr, /^usage: review.ts check/m)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
