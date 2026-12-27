import { afterEach, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})
function fixture({
  version = "1.2.3",
  groupWritable = false,
  node = null
}: {
  version?: string
  groupWritable?: boolean
  node?: string | null
} = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "pro-permissions-")))
  roots.push(dir)
  const repo = join(dir, "tmp", "projects", "checkout")
  const config = join(dir, "config")
  const home = join(dir, "codex")
  const cache = join(dir, "cache")
  const root = join(home, "plugins/cache/pro-skills/pro", version)
  const temp = join(dir, "tmp")
  const scratch = join(temp, "private")
  mkdirSync(scratch, { recursive: true, mode: 0o700 })
  const prompt = join(scratch, "brief.md")
  const proof = join(repo, "__review_tmp__/logic-abcdefgh")
  const session = join(cache, "pro-skills/reviewers/logic-abcdef")
  const state = join(session, "state.json")
  const rule = join(config, "pro-skills/reviewer-permissions/codex.json")
  const launcher = join(root, "scripts/run.sh")
  for (const path of [
    "scripts/run.sh",
    "scripts/agents.ts",
    "models.json",
    "hooks",
    "skills/setup",
    "skills/review-loop/reviewer.ts",
    "agents/reviewer-logic.md"
  ]) {
    cpSync(join(import.meta.dirname, "../..", path), join(root, path), {
      recursive: true
    })
  }
  mkdirSync(proof, { recursive: true, mode: 0o700 })
  const init = spawnSync("git", ["init", "-q", repo], {
    env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1" }
  })
  assert.equal(init.status, 0, init.stderr.toString())
  mkdirSync(session, { recursive: true, mode: 0o700 })
  writeFileSync(prompt, "private", { mode: 0o600 })
  writeFileSync(
    state,
    JSON.stringify({
      area: "logic",
      repo,
      client: "claude",
      session: "example"
    }),
    { mode: 0o600 }
  )
  // No real CLIs on PATH, even when testing a missing permission check.
  const bin = join(dir, "bin")
  mkdirSync(bin)
  symlinkSync(node ?? process.execPath, join(bin, node ? "node" : "bun"))
  writeFileSync(
    join(bin, "claude"),
    `#!/bin/sh
echo '{"session_id":"abc","result":"stub answer"}'
`,
    { mode: 0o700 }
  )
  const gitEnv: Record<string, string> = {}
  const shell = groupWritable
    ? ["-c", 'umask 0002 && exec /bin/sh "$@"', "test"]
    : []
  const run = (args: string[], data?: unknown, copilot = false) =>
    spawnSync("/bin/sh", [...shell, launcher, ...args], {
      cwd: repo,
      env: {
        ...gitEnv,
        PATH: bin,
        HOME: dir,
        XDG_CONFIG_HOME: config,
        XDG_CACHE_HOME: cache,
        CODEX_HOME: home,
        TMPDIR: temp,
        ...(copilot ? { COPILOT_HOOK_DIR: root } : {})
      },
      input: data ? JSON.stringify(data) : "",
      encoding: "utf8"
    })
  function setup(action: string, client: string) {
    const r = run(["permissions", action, client])
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  const prefix = `/bin/sh ${launcher} reviewer `
  const files = ` --repo ${repo} --prompt ${prompt}`
  const resume = `${prefix}continue logic-abcdef${files}`
  const hook = (
    command: string,
    changes: Record<string, unknown> = {},
    client = "claude"
  ) => {
    const r = run(
      [client === "codex" ? "permission-request" : "guard"],
      {
        hook_event_name:
          client === "codex" ? "PermissionRequest" : "PreToolUse",
        tool_name: "Bash",
        tool_input:
          client === "codex"
            ? { command, sandbox_permissions: "require_escalated" }
            : { command },
        ...(client === "codex" ? { turn_id: "example" } : {}),
        cwd: repo,
        ...changes
      },
      client === "copilot"
    )
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  return {
    bin,
    gitEnv,
    dir,
    repo,
    prompt,
    proof,
    scratch,
    state,
    rule,
    launcher,
    run,
    setup,
    prefix,
    files,
    resume,
    hook,
    config
  }
}

for (const client of ["claude", "copilot", "codex"]) {
  test(`${client}: permissions require opt-in, survive repeated setup and repair a moved install`, () => {
    const f = fixture()
    const file = join(
      f.config,
      "pro-skills/reviewer-permissions",
      `${client}.json`
    )
    assert.match(f.setup("status", client), /disabled/)
    assert.equal(f.run(["permissions", "repair", client]).status, 1)
    assert.ok(!existsSync(file))
    assert.match(f.setup("enable", client), /enabled/)
    const text = readFileSync(file, "utf8")
    const sibling = join(file, "../unrelated.rules")
    writeFileSync(sibling, "# personal")

    f.setup("enable", client)
    assert.equal(readFileSync(file, "utf8"), text)
    writeFileSync(file, text.replaceAll("1.2.3/", "1.2.2/"))
    assert.match(f.setup("status", client), /stale/)
    assert.equal(f.hook(f.resume, {}, client), "")
    assert.equal(f.run(["permissions", "enable", client]).status, 1)
    assert.match(f.setup("repair", client), /enabled/)
    assert.equal(readFileSync(file, "utf8"), text)
    assert.match(f.setup("disable", client), /disabled/)
    assert.ok(!existsSync(file))
    assert.equal(readFileSync(sibling, "utf8"), "# personal")
  })
}
for (const client of ["claude", "copilot", "codex"]) {
  test(`${client}: only exact parent invocations in the opted-in client get an allow`, () => {
    const f = fixture()
    const run = (cmd: string, changes = {}) => f.hook(cmd, changes, client)
    const start = `${f.prefix}start ${client} logic${f.files}`
    assert.equal(run(start), "")
    f.setup("enable", client)
    assert.equal(
      f.hook(f.resume, {}, client === "claude" ? "copilot" : "claude"),
      ""
    )
    for (const cmd of [
      start,
      `${f.resume} --proof ${f.proof}`,
      `${f.prefix}show ${client}`
    ]) {
      const r = JSON.parse(run(cmd))
      if (client === "codex") {
        assert.deepEqual(r, {
          hookSpecificOutput: {
            hookEventName: "PermissionRequest",
            decision: { behavior: "allow" }
          }
        })
        continue
      }
      assert.equal(
        (client === "claude" ? r.hookSpecificOutput : r).permissionDecision,
        "allow"
      )
    }
    if (client === "codex") {
      for (const field of [
        { sandbox_permissions: "use_default" },
        { additional_permissions: { network: { enabled: true } } },
        { prefix_rule: ["sh"] }
      ]) {
        assert.equal(
          run(start, {
            tool_input: {
              command: start,
              sandbox_permissions: "require_escalated",
              ...field
            }
          }),
          ""
        )
      }
    }
    if (client !== "codex") {
      assert.equal(run(start, { turn_id: "example" }), "")
    }
    const wrong = join(f.repo, "__review_tmp__/tests-abcdefgh")
    const other = join(f.dir, "__review_tmp__/logic-abcdefgh")
    for (const dir of [wrong, other]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
    }
    const tracked = join(f.repo, "brief.md")
    writeFileSync(tracked, "no")
    for (const bad of [
      `${start} --proof ${wrong}`,
      `${start} --proof ${other}`,
      start.replace(f.prompt, tracked),
      `${start}; pwd`,
      `${start}\nid`,
      `${start} && id`,
      `${start} --prompt ${f.prompt}`,
      start.replace(f.launcher, "/tmp/scripts/run.sh"),
      start.replace(`${client} logic`, "unknown logic"),
      f.resume.replace("abcdef", "ghijkl"),
      f.resume.replace(f.repo, f.dir),
      `${f.resume} --proof ${f.repo}`,
      start.replace(f.prompt, "/etc/hosts")
    ]) {
      assert.equal(run(bad), "", bad)
    }
    for (const extra of [
      { agent_id: "x" },
      { agent_type: "pro:reviewer-tests" },
      { agentId: "sub" },
      { agent_type: "general-purpose" },
      { agentType: "sub" },
      { parentAgentId: "parent" },
      { parent_agent_id: "parent" },
      { tool_input: { command: start, requestUnsandboxedExecution: true } },
      {
        hook_event_name: client === "codex" ? "PreToolUse" : "PermissionRequest"
      },
      { tool_input: { command: start, requestSandboxBypass: true } },
      { tool_input: { command: start, dangerouslyDisableSandbox: true } }
    ]) {
      assert.equal(run(start, extra), "")
    }
    const state = JSON.parse(readFileSync(f.state, "utf8"))
    for (const bad of [{ area: "ui" }, { session: "" }, { client: "other" }]) {
      writeFileSync(f.state, JSON.stringify({ ...state, ...bad }))
      assert.equal(run(f.resume), "")
    }
    writeFileSync(
      f.state,
      JSON.stringify({
        repo: f.dir,
        area: "logic",
        session: "id",
        client: "claude"
      })
    )
    assert.equal(run(f.resume), "")
    const link = join(f.scratch, "link.md")
    symlinkSync(f.prompt, link)
    assert.equal(run(start.replace(f.prompt, link)), "")
    f.setup("disable", client)
    assert.equal(run(start), "")
  }, 30000)
}

test("a package directory cannot redefine the checkout boundary", () => {
  const f = fixture()
  f.setup("enable", "codex")
  const pkg = join(f.repo, "package")
  mkdirSync(pkg)
  const sibling = join(f.proof, "brief.md")
  writeFileSync(sibling, "inside", { mode: 0o600 })
  const start = (cwd: string, file: string) =>
    f.hook(
      `${f.prefix}start codex logic --repo ${cwd} --prompt ${file}`,
      { cwd },
      "codex"
    )
  assert.equal(start(pkg, sibling), "")
  assert.equal(start(pkg, f.prompt), "")
  mkdirSync(join(pkg, ".git"))
  assert.equal(start(pkg, sibling), "")
  const marker = join(f.repo, ".git")
  renameSync(marker, join(f.dir, "git-data"))
  assert.equal(f.hook(f.resume, {}, "codex"), "")
  symlinkSync(join(f.dir, "git-data"), marker)
  assert.equal(start(f.repo, f.prompt), "")
  rmSync(marker)
  writeFileSync(marker, "gitdir: ../../../git-data\n")
  assert.match(start(f.repo, f.prompt), /allow/)
  assert.match(f.hook(f.resume, {}, "codex"), /allow/)
})

test("inherited Git settings and PATH cannot turn a package into a checkout", () => {
  const f = fixture()
  f.setup("enable", "codex")
  const pkg = join(f.repo, "package")
  mkdirSync(join(pkg, ".git"), { recursive: true })
  const sibling = join(f.proof, "brief.md")
  writeFileSync(sibling, "inside", { mode: 0o600 })
  const command = `${f.prefix}start codex logic --repo ${pkg} --prompt ${sibling}`
  const attempt = () => f.hook(command, { cwd: pkg }, "codex")
  f.gitEnv.GIT_DIR = join(f.repo, ".git")
  f.gitEnv.GIT_WORK_TREE = pkg
  assert.equal(attempt(), "")
  delete f.gitEnv.GIT_DIR
  delete f.gitEnv.GIT_WORK_TREE
  writeFileSync(join(f.bin, "git"), "#!/bin/sh\npwd\n", { mode: 0o700 })
  assert.equal(attempt(), "")
  assert.match(f.hook(f.resume, {}, "codex"), /allow/)
})

const node = Bun.which("node")
const supported =
  node &&
  spawnSync(node, [
    "--input-type=module",
    "-e",
    "process.exit(typeof import.meta.main === 'boolean' && process.features.typescript ? 0 : 1)"
  ]).status === 0

for (const runtime of ["bun", "node"]) {
  test.skipIf(runtime === "node" && !supported)(
    `${runtime}: checkout briefs stay excluded across case aliases under the temp root`,
    () => {
      const f = fixture({ node: runtime === "node" ? node : null })
      f.setup("enable", "codex")
      const nested = join(f.proof, "brief.md")
      writeFileSync(nested, "inside", { mode: 0o600 })
      const variant = join(
        f.repo,
        "../CHECKOUT/__review_tmp__/logic-abcdefgh/brief.md"
      )
      const alias = existsSync(variant)
      if (!alias) {
        // A case-sensitive volume can have a distinct sibling with this spelling.
        mkdirSync(join(variant, ".."), { recursive: true, mode: 0o700 })
        writeFileSync(variant, "outside", { mode: 0o600 })
      }
      for (const command of [
        `${f.prefix}start codex logic${f.files}`,
        f.resume
      ]) {
        const allowed = (file: string) =>
          f.hook(command.replace(f.prompt, file), {}, "codex").includes("allow")
        assert.equal(allowed(f.prompt), true)
        assert.equal(allowed(nested), false)
        assert.equal(allowed(variant), !alias)
      }
    }
  )
}

for (const runtime of ["bun", "node"]) {
  test.skipIf(runtime === "node" && !supported)(
    `${runtime}: hard-linked briefs require ordinary approval for start and resume`,
    () => {
      const f = fixture({ node: runtime === "node" ? node : null })
      f.setup("enable", "codex")
      const checkoutFile = join(f.repo, "notes.md")
      writeFileSync(checkoutFile, "review notes", { mode: 0o600 })
      const brief = join(f.scratch, "notes.md")
      linkSync(checkoutFile, brief)
      const commands = [`${f.prefix}start codex logic${f.files}`, f.resume]
      const run = (command: string) =>
        f.hook(command.replace(f.prompt, brief), {}, "codex")
      for (const command of commands) {
        assert.equal(run(command), "")
      }
      rmSync(checkoutFile)
      for (const command of commands) {
        assert.match(run(command), /allow/)
      }
    }
  )
  test.skipIf(runtime === "node" && !supported)(
    `${runtime}: automatic approval requires stable checkout and proof paths`,
    () => {
      const f = fixture({ node: runtime === "node" ? node : null })
      f.setup("enable", "codex")
      const shared = join(f.repo, "..")
      const link = join(f.dir, "current")
      symlinkSync(shared, link)
      const alias = join(link, "checkout")
      const linkedProof = f.proof.replace(f.repo, alias)
      const pkg = join(f.repo, "package")
      const nested = join(pkg, "__review_tmp__/logic-abcdefgh")
      mkdirSync(nested, { recursive: true, mode: 0o700 })
      const pkgLink = join(f.repo, "package-link")
      symlinkSync(pkg, pkgLink)
      for (const command of [
        `${f.prefix}start codex logic${f.files}`,
        f.resume
      ]) {
        const run = (cmd: string) => f.hook(cmd, {}, "codex")
        const linked = command.replace(f.repo, alias)
        assert.match(run(command), /allow/)
        assert.match(run(`${command} --proof ${nested}`), /allow/)
        assert.equal(run(linked), "")
        assert.equal(run(`${linked} --proof ${linkedProof}`), "")
        assert.equal(run(`${command} --proof ${linkedProof}`), "")
        assert.equal(
          run(`${command} --proof ${nested.replace(pkg, pkgLink)}`),
          ""
        )
        chmodSync(pkg, 0o777)
        assert.equal(run(`${command} --proof ${nested}`), "")
        chmodSync(pkg, 0o700)
        chmodSync(shared, 0o777)
        assert.equal(run(command), "")
        chmodSync(shared, 0o1777)
        assert.match(run(`${command} --proof ${f.proof}`), /allow/)
        chmodSync(shared, 0o700)
      }
    },
    30000
  )
}

test("group-writable checkout and proof parents need ordinary approval", () => {
  const f = fixture()
  f.setup("enable", "claude")
  const proof = `${f.resume} --proof ${f.proof}`
  const show = () => f.run(["reviewer", "show", "claude"]).stdout
  assert.match(show(), /pwd -P.*umask 077/)
  assert.match(f.hook(proof), /allow/)
  chmodSync(join(f.proof, ".."), 0o775)
  assert.equal(f.hook(proof), "")
  assert.match(f.hook(f.resume), /allow/)
  chmodSync(f.repo, 0o775)
  assert.match(show(), /ordinary approval/)
  assert.equal(f.hook(f.resume), "")
})

test.skipIf(process.platform !== "darwin")(
  "macOS directory ACL grants need ordinary approval",
  () => {
    const f = fixture()
    f.setup("enable", "claude")
    const parent = join(f.proof, "..")
    const proof = `${f.resume} --proof ${f.proof}`
    assert.match(f.hook(proof), /allow/)
    function addEntry(entry: string) {
      const acl = spawnSync("/bin/chmod", ["+a", entry, parent])
      assert.equal(acl.status, 0, acl.stderr.toString())
    }
    try {
      addEntry("everyone deny delete")
      assert.match(f.hook(proof), /allow/)
      addEntry("everyone allow add_subdirectory,delete_child")
      assert.equal(statSync(parent).mode & 0o022, 0)
      assert.equal(f.hook(proof), "")
      assert.match(f.hook(f.resume), /allow/)
    } finally {
      assert.equal(spawnSync("/bin/chmod", ["-N", parent]).status, 0)
    }
    assert.match(f.hook(proof), /allow/)
  }
)

test("brief directory, extension and write-mode safety", () => {
  const f = fixture()
  f.setup("enable", "claude")
  const cmd = `${f.resume} --proof ${f.proof}`
  assert.match(f.hook(cmd), /allow/)
  f.setup("enable", "copilot")
  const alias = join(f.dir, "alias")
  symlinkSync(f.scratch, alias)
  assert.equal(f.hook(cmd.replace(f.scratch, alias)), "")
  const shared = join(f.scratch, "..")
  chmodSync(shared, 0o777)
  assert.equal(f.hook(cmd), "")
  chmodSync(shared, 0o700)
  for (const name of [join(f.dir, "outside.md"), join(f.scratch, "brief.sh")]) {
    writeFileSync(name, "user-owned", { mode: 0o600 })
    assert.equal(f.hook(cmd.replace(f.prompt, name), {}, "copilot"), "")
  }
  for (const [path, mode] of [
    [f.scratch, 0o755],
    [f.prompt, 0o620],
    [f.proof, 0o720],
    [f.state, 0o620]
  ] as const) {
    chmodSync(path, mode)
    assert.equal(f.hook(cmd), "")
    chmodSync(path, path === f.scratch || path === f.proof ? 0o700 : 0o600)
  }
  assert.match(f.hook(cmd), /allow/)
  f.setup("enable", "codex")
  chmodSync(f.rule, 0o620)
  assert.match(f.run(["permissions", "status", "codex"]).stderr, /Unsafe/)
})
const claudeTemp = `/private/tmp/claude-${process.getuid?.()}`
test.skipIf(!existsSync(claudeTemp))(
  "only Claude accepts its own private scratchpad",
  () => {
    const f = fixture()
    const dir = mkdtempSync(join(claudeTemp, "review-test-"))
    roots.push(dir)
    const file = join(dir, "brief.md")
    writeFileSync(file, "test", { mode: 0o600 })
    for (const client of ["claude", "copilot", "codex"]) {
      f.setup("enable", client)
      assert.equal(
        Boolean(f.hook(f.resume.replace(f.prompt, file), {}, client)),
        client === "claude"
      )
    }
  }
)
test("setup locks edits and leaves a concurrent operation alone", () => {
  const f = fixture()
  f.setup("enable", "codex")
  const lock = `${f.rule}.lock`
  mkdirSync(lock)
  assert.match(f.run(["permissions", "disable", "codex"]).stderr, /EEXIST/)
  assert.ok(existsSync(lock))
  assert.match(f.run(["permissions", "status", "codex"]).stderr, /paused/)
  assert.equal(f.hook(f.resume, {}, "codex"), "")
  rmSync(lock, { recursive: true })
  assert.match(f.setup("disable", "codex"), /disabled/)
})
test("unsafe paths still allow quoted manual commands", () => {
  const f = fixture({ version: "plugin path" })
  assert.match(
    f.run(["permissions", "enable", "codex"]).stderr,
    /canonical plugin path/
  )
  assert.match(
    f.setup("status", "codex"),
    /Launcher: \/bin\/sh '[^']+plugin path\/scripts\/run.sh' reviewer/
  )
})
test("setup preserves edited files, symlinks and unrelated policy", () => {
  const f = fixture()
  f.setup("enable", "codex")
  const custom = `${readFileSync(f.rule, "utf8")}# mine\n`
  writeFileSync(f.rule, custom)
  for (const op of ["disable", "enable", "repair"]) {
    assert.match(f.run(["permissions", op, "codex"]).stderr, /Unrecognized/)
  }
  assert.equal(readFileSync(f.rule, "utf8"), custom)
  const show = f.run(["reviewer", "show", "codex"])
  assert.equal(show.status, 0, show.stderr)
  assert.match(show.stdout, /permission settings unavailable/)
  assert.match(show.stdout, /logic: codex/)
  assert.match(show.stdout, /run.sh reviewer\n/)
  rmSync(f.rule)
  symlinkSync(f.prompt, f.rule)
  assert.match(f.run(["permissions", "disable", "codex"]).stderr, /Unsafe/)
  assert.equal(readFileSync(f.prompt, "utf8"), "private")
})

test("group-writable umask still allows resuming a fresh launcher session", () => {
  const f = fixture({ groupWritable: true })
  f.setup("enable", "claude")
  const pkg = join(f.repo, "package")
  mkdirSync(pkg, { mode: 0o700 })
  function brief(name: string) {
    const path = join(f.scratch, name)
    const result = spawnSync("/bin/sh", [
      "-c",
      'umask 0002 && (umask 077 && echo review > "$1")',
      "test",
      path
    ])
    assert.equal(result.status, 0)
    assert.equal(statSync(path).mode & 0o777, 0o600)
    const proof = spawnSync(
      "/bin/sh",
      [
        "-c",
        "umask 0002 && (umask 077 && mkdir -p __review_tmp__ && mktemp -d __review_tmp__/logic-XXXXXXXX)"
      ],
      { cwd: pkg, encoding: "utf8" }
    )
    assert.equal(proof.status, 0, proof.stderr)
    assert.equal(statSync(join(pkg, "__review_tmp__")).mode & 0o777, 0o700)
    return [
      "--repo",
      f.repo,
      "--prompt",
      path,
      "--proof",
      join(pkg, proof.stdout.trim())
    ]
  }
  const first = brief("start.md")
  assert.match(
    f.hook(`${f.prefix}start claude logic ${first.join(" ")}`),
    /allow/
  )
  const start = f.run(["reviewer", "start", "claude", "logic", ...first])
  assert.equal(start.status, 0, start.stderr)
  const id = start.stdout.match(/^id: (logic-[a-zA-Z0-9]{6})$/m)?.[1]
  assert.ok(id)
  const next = brief("next.md")
  assert.match(f.hook(`${f.prefix}continue ${id} ${next.join(" ")}`), /allow/)
  const resume = f.run(["reviewer", "continue", id, ...next])
  assert.equal(resume.status, 0, resume.stderr)
})
