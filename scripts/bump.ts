// Set both plugin versions from the PR base, or verify them without editing in CI.
import { execFileSync } from "node:child_process"
import { lstatSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

export const MANIFESTS = ["plugin.json", ".claude-plugin/plugin.json"]

export function nextMinor(version: string): string {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version)
  if (!match) {
    throw new Error(`"${version}" isn't a major.minor.patch version`)
  }
  return `${match[1]}.${BigInt(match[2]) + 1n}.0`
}

function manifests(root: string, revision?: string) {
  const files = MANIFESTS.map((path) => {
    const file = join(root, path)
    if (
      !revision &&
      (!lstatSync(dirname(file)).isDirectory() || !lstatSync(file).isFile())
    ) {
      throw new Error(`${path} must be a regular file without symlinks`)
    }
    const text = revision
      ? execFileSync("git", ["show", `${revision}:${path}`], {
          cwd: root,
          encoding: "utf8"
        })
      : readFileSync(file, "utf8")
    const version = JSON.parse(text).version
    if (typeof version !== "string") {
      throw new Error(`${path} has no "version" string`)
    }
    return { file, path, text, version }
  })
  const [first, second] = files
  if (second.version !== first.version) {
    throw new Error(
      `${second.path} says ${second.version}, ${first.path} says ${first.version}`
    )
  }
  return files
}

export function bump(root: string, base: string, check = false): string {
  const sha = execFileSync(
    "git",
    ["rev-parse", "--verify", "--end-of-options", `${base}^{commit}`],
    { cwd: root, encoding: "utf8", stdio: "pipe" }
  ).trim()
  const previous = manifests(root, sha)[0].version
  const next = nextMinor(previous)
  const files = manifests(root)
  const current = files[0].version
  if (current === next) {
    return next
  }
  if (check) {
    throw new Error(
      `Expected ${next} based on ${base}, found ${current}. Rebase on main and run bun scripts/bump.ts FETCH_HEAD.`
    )
  }
  if (current !== previous) {
    throw new Error(
      `Expected ${previous} or ${next}, found ${current}. Check your base and manifest edits.`
    )
  }
  for (const { file, text } of files) {
    const data = JSON.parse(text)
    data.version = next
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  }
  return next
}

if (import.meta.main) {
  const [base, mode, ...extra] = process.argv.slice(2)
  if (!base || (mode !== undefined && mode !== "--check") || extra.length) {
    console.error("Usage: bun scripts/bump.ts <base> [--check]")
    process.exit(1)
  }
  console.log(bump(join(import.meta.dir, ".."), base, mode === "--check"))
}
