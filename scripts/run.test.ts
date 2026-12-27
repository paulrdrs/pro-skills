import { test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const launcher = join(import.meta.dir, "run.sh")
const node = Bun.which("node")
const supported =
  node &&
  spawnSync(node, [
    "--input-type=module",
    "-e",
    "process.exit(typeof import.meta.main === 'boolean' && process.features.typescript ? 0 : 1)"
  ]).status === 0

for (const [name, runtime] of [
  ["bun", process.execPath],
  ["node", supported ? node : null]
] as const) {
  test.skipIf(!runtime)(
    `installed helpers run with only ${name} and ignore project dotenv and Bun preloads`,
    () => {
      const cwd = mkdtempSync(join(tmpdir(), "pro helper-"))
      try {
        const bin = join(cwd, "bin")
        mkdirSync(bin)
        const gitPath = Bun.which("git")
        assert.ok(runtime && gitPath)
        symlinkSync(runtime, join(bin, name))
        symlinkSync(gitPath, join(bin, "git"))
        writeFileSync(join(cwd, "bunfig.toml"), 'preload = ["./missing.ts"]\n')
        writeFileSync(
          join(cwd, ".env"),
          "XDG_CONFIG_HOME=./wrong\nCODEX_HOME=./wrong\nGIT_EDITOR=true\n"
        )
        const run = (args: string[], input = "") =>
          spawnSync("/bin/sh", [launcher, ...args], {
            cwd,
            env: { HOME: cwd, PATH: bin },
            encoding: "utf8",
            input
          })
        const read = run(
          ["guard"],
          JSON.stringify({
            tool_name: "Bash",
            tool_input: { command: "git status" }
          })
        )
        assert.equal(read.status, 0, read.stderr)
        const guard = run(
          ["guard"],
          JSON.stringify({
            tool_name: "Bash",
            tool_input: { command: "git commit" }
          })
        )
        assert.equal(guard.status, 2, guard.stderr)
        assert.match(guard.stderr, /pro guard: .*GIT_EDITOR/)
        const permission = run(["permissions", "status", "claude"])
        assert.equal(permission.status, 0, permission.stderr)
        assert.match(permission.stdout, /claude: disabled/)
        const set = run([
          "models",
          "set",
          "codex",
          "reviewer-logic",
          "--model",
          "example"
        ])
        assert.equal(set.status, 0, set.stderr)
        assert.ok(existsSync(join(cwd, ".config", "pro-skills", "models.json")))
        const shown = run(["reviewer", "show", "codex"])
        assert.equal(shown.status, 0, shown.stderr)
        assert.match(shown.stdout, /logic: codex example .*\(yours\)/)
        const relink = run(["codex-link"])
        assert.equal(relink.status, 0, relink.stderr)
        assert.match(
          readFileSync(
            join(cwd, ".codex", "agents", "pro", "reviewer-logic.toml"),
            "utf8"
          ),
          /^model = "example"$/m
        )
        assert.ok(!existsSync(join(cwd, "wrong")))
        writeFileSync(join(cwd, "pr.diff"), "")
        writeFileSync(join(cwd, "drafts.json"), "[]")
        const review = run(["review", "check", "pr.diff", "drafts.json"])
        assert.equal(review.status, 0, review.stderr)
        const git = run(["git", "bad-sha"])
        assert.equal(git.status, 1)
        assert.match(git.stderr, /full merge-base SHA/)
      } finally {
        rmSync(cwd, { recursive: true, force: true })
      }
    }
  )
}
