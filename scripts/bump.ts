// Raises the plugin's minor version in both manifests (0.1.0 becomes 0.2.0) and prints the new version. Clients
// cache an installed plugin by its version, so every merge to main needs a new one; the Release workflow runs this.
//
//   bun scripts/bump.ts

import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const ROOT = dirname(import.meta.dir)

// Codex reads plugin.json, Claude Code .claude-plugin/plugin.json.
export const MANIFESTS = ["plugin.json", ".claude-plugin/plugin.json"]

const VERSION_LINE = /("version":\s*")(\d+)\.(\d+)\.(\d+)(")/

// The next minor version: the major stays, the patch resets to 0.
export function nextMinor(version: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (!match) {
    throw new Error(`"${version}" isn't a major.minor.patch version`)
  }
  return `${match[1]}.${Number(match[2]) + 1}.0`
}

// Writes the next minor version into every manifest under `root` and returns it. The manifests must agree on the
// current version; only the version line changes, so the rest of each file keeps its formatting.
export function bump(root: string): string {
  const files = MANIFESTS.map((path) => {
    const file = join(root, path)
    const text = readFileSync(file, "utf8")
    const match = VERSION_LINE.exec(text)
    if (!match) {
      throw new Error(`${path} has no "version": "major.minor.patch" line`)
    }
    return { file, path, text, version: `${match[2]}.${match[3]}.${match[4]}` }
  })
  const current = files[0].version
  const differ = files.find((f) => f.version !== current)
  if (differ) {
    throw new Error(
      `${differ.path} says ${differ.version}, ${files[0].path} says ${current}`
    )
  }
  const next = nextMinor(current)
  for (const { file, text } of files) {
    writeFileSync(file, text.replace(VERSION_LINE, `$1${next}$5`))
  }
  return next
}

if (import.meta.main) {
  try {
    console.log(bump(ROOT))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
