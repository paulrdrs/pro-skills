import { test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"

test("local fixups are temporary and CI checks every commit", () => {
  const cwd = join(import.meta.dir, "..")
  const lint = (message: string, ci: boolean) => {
    const result = spawnSync(
      process.execPath,
      ["--bun", "node_modules/.bin/commitlint"],
      {
        cwd,
        env: { ...process.env, CI: String(ci) },
        input: message,
        encoding: "utf8"
      }
    )
    return result.status
  }
  assert.equal(lint("fixup! feat: add export", false), 0)
  assert.equal(lint("feat: add export", true), 0)
  assert.equal(lint("fixup! feat: add export", true), 1)
  assert.equal(lint("chore(release): 0.1.0\n\nextra", true), 1)
})
