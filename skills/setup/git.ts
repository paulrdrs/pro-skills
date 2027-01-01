// After git fetch --tags origin, run with scripts/run.sh git and the review base.
// Only the user's global config can opt into rewriting a published branch.
import { execFileSync, spawnSync } from "node:child_process"

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim()

// Unlike status, ls-files --others without exclusions includes ignored files.
// Compare paths as Git names them, including file/directory collisions.
function checkReplay(tip: string, onto: string) {
  for (const sha of [tip, onto]) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) {
      throw new Error("Expected full commit IDs")
    }
  }
  if (git("rev-parse", "--show-prefix")) {
    throw new Error("Run the replay check from the checkout root")
  }
  const paths = (...args: string[]) => {
    const result = spawnSync("git", args, { maxBuffer: 64 * 1024 * 1024 })
    // ls-files can skip an unreadable directory, warn and still exit zero.
    // Don't depend on the wording or language of Git's diagnostics.
    if (result.error || result.status !== 0 || result.stderr.length) {
      const reason = result.error?.message || result.stderr.toString().trim()
      throw new Error(
        `Cannot verify replay paths with git ${args[0]}: ${reason || "command failed"}`
      )
    }
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
      .decode(result.stdout)
      .split("\0")
      .filter(Boolean)
  }
  const local = paths("ls-files", "--others", "-z")
  if (!local.length) {
    return
  }
  // Compare decomposed names in both case directions. On macOS, ß and ẞ
  // can name the same file, but uppercasing alone yields SS and ẞ.
  const key = (name: string) =>
    name.replace(/\/$/, "").normalize("NFD").toLowerCase().toUpperCase()
  const files = new Set<string>()
  const dirs = new Set<string>()
  function* parents(name: string) {
    for (let i = name.indexOf("/"); i >= 0; i = name.indexOf("/", i + 1)) {
      yield name.slice(0, i)
    }
  }
  for (const path of local) {
    const name = key(path)
    files.add(name)
    // Git may move a conflicting path to <path>~<side>, with optional
    // suffixes for uniqueness. A bare trailing ~ has no side name.
    for (let i = name.indexOf("~"); i >= 0; i = name.indexOf("~", i + 1)) {
      if (i + 1 < name.length && name[i + 1] !== "/") {
        dirs.add(name.slice(0, i))
      }
    }
    for (const dir of parents(name)) {
      dirs.add(dir)
    }
  }
  // The target checkout and any intermediate step can clobber ignored work
  // even when a later commit removes the path before tree verification.
  const touched = [
    ...paths(
      "diff",
      "--no-relative",
      "--no-renames",
      "--name-only",
      "-z",
      tip,
      onto,
      "--"
    ),
    ...paths(
      "log",
      "--no-show-signature",
      "--format=",
      "--no-relative",
      "--no-renames",
      "--name-only",
      "-z",
      `${onto}..${tip}`,
      "--"
    )
  ]
  for (const path of touched) {
    const name = key(path)
    if (
      files.has(name) ||
      dirs.has(name) ||
      Array.from(parents(name)).some((dir) => files.has(dir))
    ) {
      throw new Error(
        `Replay may overwrite local work at ${JSON.stringify(path)}`
      )
    }
  }
}

function mergeBase(tip: string) {
  try {
    return git("merge-base", "--all", "HEAD", tip)
  } catch {
    // Unrelated histories have no merge base and git exits with status 1.
    return undefined
  }
}

// An ancestor of HEAD may have arrived in a fast-forward. Require a local
// commit entry on this branch for every published commit the rebase can rewrite.
function createdLocally(branch: string, base: string, tip: string): boolean {
  const email = git("config", "--get", "--default", "", "user.email")
  if (!email) {
    return false
  }
  const created = new Set<string>()
  const entries = git(
    "reflog",
    "show",
    "--format=%H%x00%ge%x00%gs",
    `refs/heads/${branch}`
  )
  for (const entry of entries.split("\n")) {
    const [sha, actor, action] = entry.split("\0")
    if (actor === email && /^commit( \(amend\))?:/.test(action)) {
      created.add(sha)
    }
  }
  const commits = git("log", "--format=%H%x00%ae%x00%ce", `${base}..${tip}`)
  return commits.split("\n").every((line) => {
    const [sha, author, committer] = line.split("\0")
    return created.has(sha) && author === email && committer === email
  })
}

function plan(base: string): string {
  // Bun loads .env before running this file. Even GIT_CONFIG_GLOBAL can come from the checkout.
  if (process.versions.bun && !process.execArgv.includes("--no-env-file")) {
    throw new Error("Run the helper with bun --no-env-file")
  }
  const mode = git(
    "config",
    "--global",
    "--no-includes",
    "--get",
    "--default",
    "unpushed",
    "pro.reviewFixups"
  )
  if (mode === "never") {
    return "separate: pro.reviewFixups is never"
  }
  if (mode !== "always" && mode !== "unpushed") {
    throw new Error("pro.reviewFixups must be never, unpushed or always")
  }
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(base)) {
    throw new Error("Expected the review's full merge-base SHA")
  }
  const branch = git("branch", "--show-current")
  const range = `${base}..HEAD`
  if (!branch) {
    return "separate: HEAD is detached"
  }
  if (git("remote") !== "origin") {
    return "separate: expected origin as the only remote"
  }
  if (git("rev-parse", "--is-shallow-repository") !== "false") {
    return "separate: this is a shallow checkout"
  }
  if (
    git("remote", "get-url", "--push", "--all", "origin") !==
    git("remote", "get-url", "origin")
  ) {
    return "separate: origin has a different push destination"
  }
  if (
    git("config", "--get-all", "remote.origin.fetch") !==
    "+refs/heads/*:refs/remotes/origin/*"
  ) {
    return "separate: origin has a nonstandard fetch refspec"
  }
  if (
    git("config", "--get", "--default", "", "remote.origin.tagOpt") ===
    "--no-tags"
  ) {
    return "separate: origin disables fetching tags"
  }
  if (mergeBase(base) !== base) {
    return "separate: the review base is outside this branch"
  }
  if (git("rev-list", "--merges", range)) {
    return "separate: the review includes a merge"
  }

  // Every commit the rebase could rewrite descends from the first one.
  const commits = git("rev-list", "--reverse", range).split("\n")
  if (!commits[0]) {
    return "separate: the review range is empty"
  }
  const refs = (format: string, ...args: string[]) =>
    git("for-each-ref", `--format=%(${format})`, ...args)
  const remote = `refs/remotes/origin/${branch}`
  const upstream = refs("upstream", `refs/heads/${branch}`)
  const published = refs(
    "refname",
    `--contains=${commits[0]}`,
    "refs/remotes",
    "refs/tags"
  )
  const tip = refs("objectname", remote)
  if (!published && !tip) {
    // A branch created with 'git switch -c feature origin/main' can track
    // the default branch without publishing any of its own commits.
    if (upstream) {
      const head = "refs/remotes/origin/HEAD"
      const defaultTip = refs("objectname", head)
      if (
        !upstream.startsWith("refs/remotes/origin/") ||
        !defaultTip ||
        refs("symref", head) !== upstream
      ) {
        return "separate: the upstream isn't a verified origin default branch"
      }
      if (mergeBase(defaultTip) !== base) {
        return "separate: the upstream merge base differs from the review base"
      }
    }
    return "fixup"
  }
  if (published && published !== remote) {
    return "separate: another remote branch or tag contains the commits"
  }
  if (published !== remote || !commits.includes(tip)) {
    return "separate: the remote tip is outside the review range"
  }
  if (upstream && upstream !== remote) {
    return "separate: the published branch tracks a different upstream"
  }
  if (mode !== "always") {
    return "separate: rewriting published commits requires opt-in"
  }
  if (!createdLocally(branch, base, tip)) {
    return "separate: cannot verify local ownership of every published commit"
  }
  return `fixup published ${tip}`
}

try {
  if (process.argv[2] === "check-replay") {
    checkReplay(process.argv[3], process.argv[4])
  } else {
    console.log(plan(process.argv[2]))
  }
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
