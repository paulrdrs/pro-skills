// The caller establishes session ownership. Check Git's current evidence before
// each operation. Never discover deletion candidates by walking local projects.
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  closeSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  rmdirSync
} from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"

function requireSafe(ok: unknown, reason: string): asserts ok {
  if (!ok) {
    throw new Error(reason)
  }
}

function environment() {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_")) {
      delete env[key]
    }
  }
  env.GIT_TERMINAL_PROMPT = "0"
  env.GIT_OPTIONAL_LOCKS = "0"
  return env
}

function run(cwd: string, cmd: string, args: string[]) {
  const result = spawnSync(cmd, args, {
    cwd,
    env: environment(),
    encoding: "utf8",
    timeout: 30000,
    maxBuffer: 8 * 1024 * 1024
  })
  // With +D, lsof can exit 1 if even one descendant isn't open.
  // checkUnused still requires an exact match for both probe handles.
  const unmatched = cmd === "lsof" && result.status === 1
  requireSafe(
    (result.status === 0 || unmatched) &&
      !result.error &&
      !result.stderr.trim(),
    `${cmd} ${args[0]} failed or warned`
  )
  return result.stdout.replace(/\n$/, "")
}

function git(cwd: string, ...args: string[]) {
  return run(cwd, "git", args)
}

function worktrees(repo: string) {
  return git(repo, "worktree", "list", "--porcelain", "-z")
    .split("\0\0")
    .filter(Boolean)
    .map((block) => block.split("\0"))
}

// macOS may return decomposed names for Git's precomposed paths.
export function pathKey(file: string, platform = process.platform) {
  return platform === "darwin" ? file.normalize("NFC") : file
}

export function checkAlias(expectedPath: string, actualPath: string) {
  const expected = lstatSync(expectedPath)
  const actual = lstatSync(actualPath)
  requireSafe(
    expected.dev === actual.dev && expected.ino === actual.ino,
    "ambiguous tracked filename"
  )
}

// A clean status can come from cached timestamps. Compare actual bytes
// against HEAD, including symlink targets. Keep filtered files on mismatch.
function checkContents(root: string, sha: string) {
  const tree = new Map<string, { file: string; object: string }>()
  for (const entry of git(root, "ls-tree", "-rz", sha).split("\0")) {
    if (!entry) {
      continue
    }
    const tab = entry.indexOf("\t")
    const name = entry.slice(tab + 1)
    requireSafe(!name.includes("\uFFFD"), "cannot verify filename")
    const file = join(root, name)
    requireSafe(!tree.has(pathKey(file)), "ambiguous tracked filename")
    tree.set(pathKey(file), { file, object: entry.slice(0, tab) })
  }
  const buffer = Buffer.alloc(64 * 1024)
  function visit(path: string) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      // Git status overlooks .git inside otherwise tracked directories.
      if (entry.name.toLowerCase() === ".git") {
        requireSafe(
          path === root && entry.name === ".git",
          "nested Git repository"
        )
        continue
      }
      const file = join(path, entry.name)
      const tracked = tree.get(pathKey(file))
      if (tracked && tracked.file !== file) {
        checkAlias(tracked.file, file)
      }
      if (entry.isDirectory()) {
        if (tracked?.object.startsWith("160000 commit ")) {
          requireSafe(readdirSync(file).length === 0, "populated submodule")
          tree.delete(pathKey(file))
        } else {
          visit(file)
        }
        continue
      }
      const stat = lstatSync(file)
      const hash = createHash(sha.length === 40 ? "sha1" : "sha256")
      let mode: string
      if (stat.isSymbolicLink()) {
        const link = readlinkSync(file, { encoding: "buffer" })
        mode = "120000"
        hash.update(`blob ${link.length}\0`).update(link)
      } else {
        requireSafe(stat.isFile(), "unexpected file type")
        mode = stat.mode & 0o100 ? "100755" : "100644"
        hash.update(`blob ${stat.size}\0`)
        const fd = openSync(file, "r")
        try {
          while (true) {
            const count = readSync(fd, buffer, 0, buffer.length, null)
            if (!count) {
              break
            }
            hash.update(buffer.subarray(0, count))
          }
        } finally {
          closeSync(fd)
        }
      }
      requireSafe(
        tracked?.object === `${mode} blob ${hash.digest("hex")}`,
        "tracked contents differ from HEAD"
      )
      tree.delete(pathKey(file))
    }
  }
  visit(root)
  requireSafe(!tree.size, "missing tracked contents")
}

// Deleting a worktree or branch also drops its reflog. Keep old commits
// (including abandoned detached work) if no current ref reaches them.
function checkHistory(path: string, ref: string) {
  // The porcelain only shows new tips. Expiry can leave a commit solely
  // on the old side of an entry. For other storage backends ask Git to
  // check every reflog, even if it means keeping an unrelated checkout.
  const log = join(git(path, "rev-parse", "--absolute-git-dir"), "logs", ref)
  const tips = new Set<string>()
  const file = lstatSync(log, { throwIfNoEntry: false })
  if (file) {
    requireSafe(
      file.isFile() &&
        realpathSync(log) === log &&
        file.size <= 8 * 1024 * 1024,
      "cannot verify reflog"
    )
    const contents = readFileSync(log, "utf8")
    if (!contents) {
      return
    }
    for (const line of contents.replace(/\n$/, "").split("\n")) {
      const pair = line.split(" ", 2)
      requireSafe(pair.length === 2, "invalid reflog")
      for (const oid of pair) {
        requireSafe(
          /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(oid),
          "invalid reflog"
        )
        if (!/^0+$/.test(oid)) {
          tips.add(oid)
        }
      }
    }
  } else {
    tips.add("--reflog")
  }
  requireSafe(
    !git(path, "rev-list", "-1", ...tips, "--not", "--all"),
    "unpublished reflog history"
  )
}

function checkoutIdentity(
  repo: string,
  path: string,
  sha: string,
  ref: string
) {
  const [primary, ...others] = worktrees(repo)
  requireSafe(primary?.[0] === `worktree ${repo}`, "expected primary checkout")
  const item = others.find((fields) => fields[0] === `worktree ${path}`)
  requireSafe(
    item && isAbsolute(path) && realpathSync(path) === path,
    "not an exact linked worktree"
  )
  requireSafe(
    item.length === 3 &&
      item[1] === `HEAD ${sha}` &&
      item[2] === (ref === "detached" ? ref : `branch ${ref}`),
    "locked, stale or changed worktree"
  )
  for (const dir of [
    repo,
    realpathSync(process.cwd()),
    realpathSync(import.meta.dirname)
  ]) {
    requireSafe(dir !== path && !dir.startsWith(`${path}/`), "worktree in use")
  }
  requireSafe(
    !others.some((fields) => fields[0].startsWith(`worktree ${path}/`)),
    "nested worktree"
  )
  const common = git(
    path,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir"
  )
  requireSafe(
    common ===
      git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir") &&
      git(path, "rev-parse", "--show-toplevel") === path,
    "different checkout"
  )
  const admin = git(path, "rev-parse", "--absolute-git-dir")
  requireSafe(
    realpathSync(admin) === admin &&
      admin.startsWith(`${common}/worktrees/`) &&
      lstatSync(join(path, ".git")).isFile() &&
      resolve(
        admin,
        readFileSync(join(admin, "gitdir"), "utf8").replace(/\n$/, "")
      ) === join(path, ".git") &&
      git(path, "rev-parse", "HEAD") === sha,
    "unexpected worktree metadata"
  )
  requireSafe(
    !lstatSync(join(admin, "modules"), { throwIfNoEntry: false }),
    "retained submodule metadata"
  )
  for (const marker of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "rebase-apply",
    "rebase-merge",
    "sequencer",
    "BISECT_LOG",
    "index.lock"
  ]) {
    requireSafe(
      !lstatSync(join(admin, marker), { throwIfNoEntry: false }),
      "operation in progress"
    )
  }
  requireSafe(
    !git(
      path,
      "for-each-ref",
      "refs/worktree",
      "refs/bisect",
      "refs/rewritten"
    ),
    "private worktree refs"
  )
  return admin
}

// Require positive evidence that lsof inspected both directories. Missing
// tools, warnings, missing probes and any additional handles all block removal.
function checkUnused(repo: string, path: string, admin: string) {
  const handles: number[] = []
  try {
    handles.push(openSync(path, "r"))
    handles.push(openSync(admin, "r"))
    const report = run(repo, "lsof", ["-nP", "-Fpf", "+D", path, "+D", admin])
    const expected = [`p${process.pid}`, ...handles.map((fd) => `f${fd}`)]
    requireSafe(
      report.split("\n").sort().join("\n") === expected.sort().join("\n"),
      "worktree in use or exclusive access unknown"
    )
  } finally {
    for (const fd of handles) {
      closeSync(fd)
    }
  }
}

function checkStatus(path: string) {
  requireSafe(
    !git(
      path,
      "-c",
      "core.fsmonitor=false",
      "status",
      "--porcelain=v1",
      "-z",
      "--ignored",
      "--untracked-files=all",
      "--ignore-submodules=none"
    ),
    "uncommitted, untracked or ignored files"
  )
}

function checkout(repo: string, path: string, sha: string, ref: string) {
  const admin = checkoutIdentity(repo, path, sha, ref)
  const entries = git(path, "ls-files", "-v", "-z").split("\0")
  requireSafe(
    entries.every((entry) => !entry || entry.startsWith("H ")),
    "hidden index changes"
  )
  checkStatus(path)
  checkUnused(repo, path, admin)
  checkContents(path, sha)
  // An existing process can retain the moved checkout as its working
  // directory. Recheck history and identity after the slow file walk.
  checkHistory(path, "HEAD")
  requireSafe(
    checkoutIdentity(repo, path, sha, ref) === admin,
    "changed worktree"
  )
  return admin
}

// Isolate the checkout from writers using its old path. Git's own removal
// check would allow an ignored file that arrived while we were checking.
function remove(
  repo: string,
  path: string,
  sha: string,
  ref: string,
  admin: string
) {
  const dir = mkdtempSync(join(dirname(path), ".done-"))
  const isolated = join(dir, "checkout")
  try {
    git(repo, "worktree", "move", "--", path, isolated)
    requireSafe(
      checkout(repo, isolated, sha, ref) === admin,
      "changed worktree"
    )
    checkStatus(isolated)
    git(repo, "worktree", "remove", "--", isolated)
  } catch (error) {
    if (lstatSync(isolated, { throwIfNoEntry: false })) {
      try {
        requireSafe(!lstatSync(path, { throwIfNoEntry: false }), "path reused")
        git(repo, "worktree", "move", "--", isolated, path)
      } catch {
        throw new Error(`inspect worktree at ${isolated} and ${path}`)
      }
    } else if (!lstatSync(path, { throwIfNoEntry: false })) {
      throw new Error(`check removal of ${path} and Git metadata`)
    }
    throw error
  } finally {
    if (readdirSync(dir).length === 0) {
      rmdirSync(dir)
    }
  }
}

function merged(repo: string, ref: string, sha: string) {
  if (ref === "detached") {
    return
  }
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+)\/([\w.-]+?)(?:\.git)?$/.exec(
      git(repo, "remote", "get-url", "origin")
    )
  if (!match) {
    return
  }
  const slug = `${match[1]}/${match[2]}`
  const branch = ref.slice("refs/heads/".length)
  const query = encodeURIComponent(`${match[1]}:${branch}`)
  const results = JSON.parse(
    run(repo, "gh", [
      "api",
      "--hostname",
      "github.com",
      `repos/${slug}/pulls?state=closed&head=${query}&per_page=100`
    ])
  )
  return results.find(
    (pr: {
      merged_at: string
      head: { ref: string; sha: string; repo: { full_name: string } }
      base: { repo: { full_name: string } }
    }) =>
      pr.merged_at &&
      pr.head.ref === branch &&
      pr.head.sha === sha &&
      pr.head.repo?.full_name === slug &&
      pr.base.repo.full_name === slug
  )?.number
}

function branchTip(repo: string, ref: string, sha: string) {
  requireSafe(ref.startsWith("refs/heads/"), "expected local branch")
  git(repo, "check-ref-format", ref)
  // During rebase and bisect the checkout can be detached from its branch.
  const common = git(
    repo,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir"
  )
  const linked = join(common, "worktrees")
  const admins = [common]
  if (lstatSync(linked, { throwIfNoEntry: false })) {
    admins.push(...readdirSync(linked).map((name) => join(linked, name)))
  }
  for (const admin of admins) {
    for (const marker of ["rebase-apply", "rebase-merge", "BISECT_LOG"]) {
      requireSafe(
        !lstatSync(join(admin, marker), { throwIfNoEntry: false }),
        "operation in progress"
      )
    }
  }
  const info = git(
    repo,
    "for-each-ref",
    "--format=%(objectname) %(symref) %(worktreepath)",
    ref
  )
  requireSafe(info === `${sha}  `, "branch moved, in use or missing")
}

// The lock protects the tip and its history, but another checkout can still
// change HEAD. Check occupancy last. Abort by closing stdin without a commit.
async function deleteBranch(repo: string, ref: string, sha: string) {
  const child = spawn("git", ["update-ref", "--stdin", "--no-deref"], {
    cwd: repo,
    env: environment(),
    timeout: 30000
  })
  let warned = false
  child.stderr.on("data", () => {
    warned = true
  })
  child.stdin.on("error", () => {
    warned = true
  })
  const closed = new Promise<boolean>((resolve) => {
    child.on("error", () => resolve(false))
    child.on("close", (code) => resolve(code === 0))
  })
  let output = ""
  let sent = false
  try {
    child.stdin.write(`start\ndelete ${ref} ${sha}\nprepare\n`)
    for await (const chunk of child.stdout) {
      output += chunk
      if (!sent && output === "start: ok\nprepare: ok\n") {
        checkHistory(repo, ref)
        branchTip(repo, ref, sha)
        requireSafe(!warned, "git update-ref warned")
        sent = true
        child.stdin.end("commit\n")
      }
    }
  } finally {
    if (!sent) {
      child.stdin.end("abort\n")
    }
    await closed
  }
  requireSafe(
    (await closed) && !warned && output.endsWith("commit: ok\n"),
    "git update-ref failed or warned"
  )
}

export async function done(args: string[]) {
  const [action, repo, target, sha, ref] = args
  const branch = action === "branch" || action === "scan-branch"
  requireSafe(
    branch
      ? args.length === 4
      : (action === "scan" || action === "remove") && args.length === 5,
    "invalid done arguments"
  )
  requireSafe(
    isAbsolute(repo) &&
      realpathSync(repo) === repo &&
      git(repo, "rev-parse", "--show-toplevel") === repo &&
      worktrees(repo)[0]?.[0] === `worktree ${repo}`,
    "expected primary checkout"
  )
  requireSafe(
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha),
    "expected full commit ID"
  )
  let admin: string | undefined
  if (branch) {
    branchTip(repo, target, sha)
  } else {
    requireSafe(
      ref === "detached" || ref.startsWith("refs/heads/"),
      "expected branch ref or detached"
    )
    admin = checkout(repo, target, sha, ref)
  }
  // Without a configured remote, ls-remote can read a directory named origin.
  git(repo, "remote", "get-url", "origin")
  const remote = git(
    repo,
    "ls-remote",
    "--symref",
    "origin",
    "HEAD",
    "refs/heads/*"
  ).split("\n")
  if (branch) {
    const defaultRef = remote.find(
      (line) => line.startsWith("ref: ") && line.endsWith("\tHEAD")
    )
    requireSafe(
      defaultRef &&
        defaultRef !== `ref: ${target}\tHEAD` &&
        !["refs/heads/main", "refs/heads/master"].includes(target),
      "default or unknown branch"
    )
    const pr = merged(repo, target, sha)
    requireSafe(Number.isSafeInteger(pr), "no matching merged PR")
    branchTip(repo, target, sha)
    checkHistory(repo, target)
    if (action === "scan-branch") {
      return { ready: target, pr }
    }
    // Compare and delete atomically. Leave branch configuration untouched.
    try {
      await deleteBranch(repo, target, sha)
    } catch (error) {
      if (!git(repo, "for-each-ref", "--format=%(refname)", target)) {
        return {
          missing: target,
          pr,
          warning: "Check branch deletion before continuing"
        }
      }
      throw error
    }
    return { deleted: target, pr }
  }
  const published = remote.some((line) =>
    line.startsWith(`${sha}\trefs/heads/`)
  )
  const pr = published ? undefined : merged(repo, ref, sha)
  requireSafe(
    published || Number.isSafeInteger(pr),
    "tip not verified on origin"
  )
  if (action === "scan") {
    return { ready: target, pr }
  }
  requireSafe(
    admin && checkout(repo, target, sha, ref) === admin,
    "changed worktree"
  )
  remove(repo, target, sha, ref, admin)
  return { removed: target, pr }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await done(process.argv.slice(2))))
  } catch (error) {
    console.error(JSON.stringify({ skipped: (error as Error).message }))
    process.exitCode = 1
  }
}
