import { afterEach, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readModels } from "../../scripts/agents.ts"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})
const script = join(import.meta.dirname, "reviewer.ts")
function fixture(cacheMode?: "nested" | "alias" | "case") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "review test.")))
  roots.push(root)
  const repo = join(root, "checkout")
  const config = join(root, "pro-skills")
  const prompt = join(root, "brief")
  const argsFile = join(root, "args")
  const cache = join(root, "cache", "pro-skills", "reviewers")
  mkdirSync(config)
  mkdirSync(repo)
  if (cacheMode === "alias") {
    symlinkSync(repo, join(root, "cache"))
  }
  writeFileSync(prompt, "private review brief")
  for (const client of ["claude", "codex", "copilot"]) {
    writeFileSync(
      join(root, client),
      `#!/bin/sh
printf '%s\\n' "$TMPDIR" "$TMP" "$TEMP" "$TMPPREFIX" >> "$LOG.temp"
if [ "$1" = mcp ]; then
  case "$CODEX_HOME" in */probe-*) ;; *) exit 1 ;; esac
  [ -d "$CODEX_HOME" ] && [ ! -e "$CODEX_HOME/config.toml" ] || exit 1
  pwd > "$LOG.probe.cwd"
  echo "$@" > "$LOG.probe"
  if [ -f "$LOG.fail" ]; then echo '[]'; exit 1; fi
  if [ -f "$LOG.servers" ]; then read -r servers < "$LOG.servers"; echo "$servers"; else echo '[]'; fi
  exit 0
fi
pwd > "$LOG.cwd"
printf '%s\\n' "$@" > "$LOG"
while IFS= read -r line || [ -n "$line" ]; do printf '%s\\n' "$line"; done > "$LOG.prompt"
case "$0" in
*/codex)
  while [ "$1" != "-o" ]; do shift || exit 1; done
  echo ok > "$2"
  echo '{"type":"thread.started","thread_id":"abc"}';;
*/claude) echo '{"session_id":"abc","result":"ok"}';;
*/copilot)
  echo '{"type":"assistant.message","data":{"content":"ok"}}'
  echo '{"type":"result","exitCode":0,"sessionId":"abc"}';;
esac`,
      { mode: 0o700 }
    )
  }
  function run(...args: string[]) {
    return spawnSync(
      process.execPath,
      ["--no-env-file", script, ...args, "--repo", repo, "--prompt", prompt],
      {
        cwd: repo,
        env: {
          PATH: root,
          HOME: root,
          TMPDIR: root,
          TMP: root,
          TEMP: root,
          TMPPREFIX: root,
          XDG_CONFIG_HOME: root,
          XDG_CACHE_HOME:
            cacheMode === "case"
              ? join(root, "CHECKOUT", ".cache")
              : cacheMode === "nested"
                ? repo
                : join(root, "cache"),
          LOG: argsFile
        },
        encoding: "utf8"
      }
    )
  }
  function proof(name: string) {
    const folder = join(repo, "__review_tmp__", name)
    mkdirSync(folder, { recursive: true })
    return folder
  }
  return {
    root,
    repo,
    cache,
    run,
    proof,
    config: join(config, "models.json"),
    argv: () => readFileSync(argsFile, "utf8").trim().split("\n"),
    log: argsFile
  }
}

for (const client of ["claude", "codex", "copilot"] as const) {
  test(`${client}: fresh, rotated and read-only sessions use the same isolated reviewer`, () => {
    const f = fixture()
    const a = f.proof("logic-ABCDEFGH")
    const b = f.proof("logic-12345678")
    let id = ""
    for (const proof of client === "copilot"
      ? [undefined, undefined]
      : [a, b, undefined]) {
      const result = f.run(
        ...(id ? ["continue", id] : ["start", client, "logic"]),
        ...(proof ? ["--proof", proof] : [])
      )
      assert.equal(result.status, 0, result.stderr)
      const current = result.stdout.split("\n")[0].slice(4)
      if (id) {
        assert.equal(current, id)
      }
      const argv = f.argv()
      const model = readModels()[client]["reviewer-logic"]
      assert.ok(argv.includes(model.model))
      assert.equal(
        readFileSync(`${f.log}.cwd`, "utf8").trim(),
        join(f.cache, current, "work")
      )
      const input = readFileSync(`${f.log}.prompt`, "utf8")
      assert.match(input, /behaviour/)
      assert.match(input, /private review brief/)
      assert.ok(!argv.join(" ").includes("private review brief"))
      if (proof) {
        assert.ok(input.includes(proof))
        assert.match(input, /printf/)
        assert.match(input, /pnpm exec jest/)
        assert.match(input, /available offline/)
        assert.match(input, /literal shell argument/)
        assert.match(
          input,
          /--runInBand --no-watchman --cacheDirectory=.* --runTestsByPath/
        )
      } else {
        assert.match(input, /Read only\. No writes or tests/)
        assert.doesNotMatch(input, /--cacheDirectory/)
      }
      for (const other of [a, b]) {
        if (proof !== other) {
          assert.ok(!argv.join(" ").includes(other))
          assert.ok(!input.includes(other))
        }
      }
      assert.equal(/git -C .* show/.test(input), client === "claude")
      assert.equal(/request the pinned diff/.test(input), client === "claude")
      if (client === "claude") {
        const settings = JSON.parse(argv[argv.indexOf("--settings") + 1])
        assert.deepEqual(settings.sandbox.filesystem, {
          allowWrite: proof ? [proof] : [],
          denyWrite: [f.cache]
        })
        assert.equal(settings.sandbox.failIfUnavailable, true)
        assert.equal(settings.sandbox.autoAllowBashIfSandboxed, true)
        assert.equal(settings.sandbox.excludedCommands, undefined)
        assert.equal(settings.sandbox.allowUnsandboxedCommands, false)
        assert.equal(settings.sandbox.enabled, true)
        assert.ok(argv.includes("--strict-mcp-config"))
        assert.equal(argv[argv.indexOf("--tools") + 1], "Read,Grep,Glob,Bash")
        assert.equal(argv[argv.indexOf("--setting-sources") + 1], "")
        assert.equal(argv[argv.indexOf("--permission-mode") + 1], "dontAsk")
        assert.equal(argv[argv.indexOf("--allowedTools") + 1], "Read,Grep,Glob")
        assert.equal(argv[argv.indexOf("--effort") + 1], model.effort)
        assert.equal(argv.includes("--resume"), Boolean(id))
        if (id) {
          assert.equal(argv[argv.indexOf("--resume") + 1], "abc")
        }
      } else if (client === "codex") {
        const conf = Bun.TOML.parse(
          argv
            .flatMap((arg, i) => (arg === "-c" ? [argv[i + 1]] : []))
            .join("\n")
        ) as Record<string, unknown>
        assert.equal(
          readFileSync(`${f.log}.probe.cwd`, "utf8").trim(),
          join(f.cache, current, "work")
        )
        assert.equal(
          readFileSync(`${f.log}.probe`, "utf8").trim(),
          "mcp list --json --disable apps --disable plugins --disable hooks"
        )
        assert.equal(conf.default_permissions, "review")
        assert.deepEqual(
          conf.shell_environment_policy,
          proof
            ? {
                set: {
                  TMPDIR: proof,
                  TMP: proof,
                  TEMP: proof,
                  TMPPREFIX: join(proof, "zsh")
                }
              }
            : undefined
        )
        assert.deepEqual(conf.permissions, {
          review: {
            network: { enabled: false },
            filesystem: {
              ":root": "read",
              ...(proof ? { [proof]: "write" } : {})
            }
          }
        })
        assert.deepEqual(conf.agents, { enabled: false })
        assert.equal(conf.approval_policy, "never")
        assert.equal(conf.model_reasoning_effort, model.effort)
        assert.deepEqual(conf.skills, { include_instructions: false })
        assert.deepEqual(conf.features, {
          memories: false,
          image_generation: false,
          request_permissions_tool: false
        })
        if (id) {
          assert.deepEqual(argv.slice(-2), ["abc", "-"])
        }
        assert.equal(conf.web_search, "disabled")
        assert.ok(argv.includes("--ignore-user-config"))
        for (const name of ["apps", "plugins", "hooks"]) {
          assert.equal(argv[argv.indexOf(name) - 1], "--disable")
        }
        assert.equal(argv.includes("resume"), Boolean(id))
      } else {
        assert.equal(argv[argv.indexOf("--reasoning-effort") + 1], model.effort)
        assert.ok(argv.includes("--disable-builtin-mcps"))
        assert.ok(argv.includes("--no-custom-instructions"))
        assert.deepEqual(
          argv.slice(
            argv.indexOf("--available-tools") + 1,
            argv.indexOf("--model")
          ),
          ["view", "glob", "rg"]
        )
        assert.equal(argv.includes("--resume=abc"), Boolean(id))
      }
      id = current
    }
    // Both the CLI itself and the Codex MCP preflight stay outside the proof.
    const launches = client === "copilot" ? 2 : 3
    const calls = client === "codex" ? launches * 2 : launches
    assert.equal(
      readFileSync(`${f.log}.temp`, "utf8"),
      `${f.root}\n`.repeat(calls * 4)
    )
  })
}

test("rejects foreign, aliased or wrong-area proofs and unsupported clients", () => {
  const f = fixture()
  const foreign = join(f.root, "other", "__review_tmp__", "logic-ABCDEFGH")
  mkdirSync(foreign, { recursive: true })
  const unsafe = join(f.repo, "package[1]", "__review_tmp__", "logic-ABCDEFGH")
  mkdirSync(unsafe, { recursive: true })
  assert.match(
    f.run("start", "claude", "logic", "--proof", unsafe).stderr,
    /Unsafe proof path/
  )
  const link = join(f.repo, "link")
  symlinkSync(f.proof("logic-ABCDEFGH"), link)
  mkdirSync(join(f.repo, "sub"))
  symlinkSync(
    join(f.repo, "__review_tmp__"),
    join(f.repo, "sub", "__review_tmp__")
  )
  for (const path of [
    join(f.repo, "sub", "__review_tmp__", "logic-ABCDEFGH"),
    foreign,
    link,
    f.proof("logic-bad"),
    f.proof("tests-ABCDEFGH"),
    f.root
  ]) {
    assert.match(
      f.run("start", "codex", "logic", "--proof", path).stderr,
      /--proof must/
    )
  }
  assert.match(
    f.run("start", "copilot", "logic", "--proof", f.proof("logic-ABCDEFGH"))
      .stderr,
    /read-only/
  )
  assert.notEqual(f.run("start", "other", "logic").status, 0)
  assert.match(f.run("continue", "../escape").stderr, /Expected start/)
})

test("personal routing survives a config change until a new review", () => {
  const f = fixture()
  writeFileSync(
    f.config,
    JSON.stringify({
      runtimes: { "reviewer-logic": "claude" },
      claude: { "reviewer-logic": { model: "claude-custom", effort: "low" } }
    })
  )
  const result = f.run("start", "codex", "logic")
  assert.match(result.stdout, /claude-custom, low/)
  const id = result.stdout.split("\n")[0].slice(4)
  writeFileSync(f.config, "{}")
  assert.match(f.run("continue", id).stdout, /claude-custom, low/)
  assert.equal(f.argv()[f.argv().indexOf("--effort") + 1], "low")
  assert.match(f.run("start", "codex", "logic").stdout, /\(codex\)/)
  const state = join(f.cache, id, "state.json")
  const data = JSON.parse(readFileSync(state, "utf8"))
  writeFileSync(state, JSON.stringify({ ...data, session: "wrong" }))
  assert.match(f.run("continue", id).stderr, /unexpected reviewer session/)
  writeFileSync(state, JSON.stringify({ ...data, repo: f.root }))
  assert.match(f.run("continue", id).stderr, /Invalid reviewer state/)
})

test("no fallback or leaked transcript when a launch fails", () => {
  const f = fixture()
  writeFileSync(
    join(f.root, "codex"),
    "#!/bin/sh\nif [ \"$1\" = mcp ]; then echo '[]'; exit 0; fi\necho private-transcript\nexit 1\n"
  )
  const result = f.run("start", "codex", "logic")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /codex failed/)
  assert.doesNotMatch(result.stderr, /private-transcript/)
  assert.equal(result.stdout, "")
})

test("missing output cannot pass as a clean review", () => {
  const f = fixture()
  writeFileSync(
    join(f.root, "claude"),
    `#!/bin/sh
echo '{"session_id":"abc","result":""}'
`
  )
  assert.match(f.run("start", "claude", "logic").stderr, /Missing answer/)
})

test("no checkout writes through a direct or aliased cache", () => {
  for (const mode of ["nested", "alias"] as const) {
    const f = fixture(mode)
    assert.match(
      f.run("start", "codex", "logic").stderr,
      /Keep launcher state outside/
    )
    assert.equal(existsSync(join(f.repo, "pro-skills")), false)
  }
})
test("reject reused assignments even after a static round", () => {
  const f = fixture()
  const proof = f.proof("logic-ABCDEFGH")
  const start = f.run("start", "claude", "logic", "--proof", proof)
  const id = start.stdout.split("\n")[0].slice(4)
  assert.equal(f.run("continue", id).status, 0)
  assert.match(f.run("continue", id, "--proof", proof).stderr, /EEXIST/)
})
test("cache paths respect case-insensitive directories", () => {
  const f = fixture("case")
  if (!existsSync(join(f.root, "CHECKOUT"))) {
    return
  }
  assert.match(
    f.run("start", "claude", "logic").stderr,
    /Keep launcher state outside/
  )
  assert.equal(existsSync(join(f.repo, ".cache", "pro-skills")), false)
})
test("overlapping reads cannot replace a reviewer answer", () => {
  const f = fixture()
  const id = f.run("start", "codex", "logic").stdout.split("\n")[0].slice(4)
  const lock = join(f.cache, id, "active")
  mkdirSync(lock)
  rmSync(f.log)
  assert.match(f.run("continue", id).stderr, /EEXIST/)
  assert.equal(existsSync(f.log), false)
  assert.ok(existsSync(lock))
  rmSync(lock, { recursive: true })
  writeFileSync(`${f.log}.fail`, "")
  assert.match(f.run("continue", id).stderr, /Cannot check/)
  assert.equal(existsSync(lock), false)
  rmSync(`${f.log}.fail`)
  assert.equal(f.run("continue", id).status, 0)
})
test("a recreated directory cannot reuse a proof path", () => {
  const f = fixture()
  const proof = f.proof("logic-ABCDEFGH")
  const id = f
    .run("start", "claude", "logic", "--proof", proof)
    .stdout.split("\n")[0]
    .slice(4)
  renameSync(proof, join(f.root, "archived"))
  mkdirSync(proof)
  assert.match(f.run("continue", id, "--proof", proof).stderr, /EEXIST/)
})
test("recreation under another spelling cannot restore an earlier path", () => {
  const f = fixture()
  const proof = f.proof("logic-ABCDEFGH")
  const start = f.run("start", "claude", "logic", "--proof", proof)
  assert.equal(start.status, 0, start.stderr)
  const id = start.stdout.split("\n")[0].slice(4)
  renameSync(proof, join(f.root, "archived"))
  const fresh = f.proof("logic-abcdefgh")
  const result = f.run("continue", id, "--proof", fresh)
  if (existsSync(proof)) {
    assert.match(result.stderr, /EEXIST/)
  } else {
    assert.equal(result.status, 0, result.stderr)
  }
})

test("a removed proof does not block a fresh assignment", () => {
  const f = fixture()
  const proof = f.proof("logic-ABCDEFGH")
  const start = f.run("start", "claude", "logic", "--proof", proof)
  assert.equal(start.status, 0, start.stderr)
  const id = start.stdout.split("\n")[0].slice(4)
  rmSync(proof, { recursive: true })
  const result = f.run("continue", id, "--proof", f.proof("logic-12345678"))
  assert.equal(result.status, 0, result.stderr)
})
test("a previous proof cannot be reused under another name", () => {
  const f = fixture()
  const proof = f.proof("logic-ABCDEFGH")
  const id = f
    .run("start", "claude", "logic", "--proof", proof)
    .stdout.split("\n")[0]
    .slice(4)
  const renamed = join(f.repo, "__review_tmp__", "logic-HGFEDCBA")
  renameSync(proof, renamed)
  assert.match(f.run("continue", id, "--proof", renamed).stderr, /EEXIST/)
})
test("Codex checks MCP before launch on start and resume without logging the listing", () => {
  const f = fixture()
  writeFileSync(`${f.log}.servers`, '[{"enabled":false}]\n')
  const start = f.run("start", "codex", "logic")
  assert.equal(start.status, 0, start.stderr)
  const id = start.stdout.split("\n")[0].slice(4)
  rmSync(f.log)
  for (const listing of [
    '[{"enabled":true,"secret":"sensitive"}]',
    "[{}]",
    "sensitive invalid JSON",
    "{}"
  ]) {
    writeFileSync(`${f.log}.servers`, `${listing}\n`)
    for (const args of [
      ["start", "codex", "logic"],
      ["continue", id]
    ]) {
      const result = f.run(...args)
      assert.match(result.stderr, /Cannot (isolate|check) Codex MCP/)
      assert.doesNotMatch(result.stderr, /sensitive/)
      assert.equal(result.stdout, "")
      assert.equal(existsSync(f.log), false)
    }
  }
  writeFileSync(`${f.log}.fail`, "")
  const proof = f.proof("logic-ABCDEFGH")
  const resume = () => f.run("continue", id, "--proof", proof)
  assert.match(resume().stderr, /Cannot check Codex MCP/)
  assert.equal(existsSync(f.log), false)
  rmSync(`${f.log}.fail`)
  rmSync(`${f.log}.servers`)
  assert.match(resume().stderr, /EEXIST/)
})
test("Claude and Copilot error responses never count as reviews", () => {
  const f = fixture()
  for (const [client, reply] of [
    ["claude", '{"is_error":true,"session_id":"abc","result":"API Error"}'],
    [
      "copilot",
      '{"type":"assistant.message","data":{"content":"partial"}}\n{"type":"result","exitCode":1,"sessionId":"abc"}'
    ]
  ]) {
    writeFileSync(join(f.root, client), `#!/bin/sh\necho '${reply}'\n`)
    const result = f.run("start", client, "logic")
    assert.equal(result.status, 1)
    assert.match(
      result.stderr,
      client === "claude" ? /claude: API Error/ : /Missing answer or unexpected/
    )
    assert.equal(result.stdout, "")
  }
})
test("Codex cannot return a stale answer on resume", () => {
  const f = fixture()
  const id = f.run("start", "codex", "logic").stdout.split("\n")[0].slice(4)
  const path = join(f.root, "codex")
  writeFileSync(path, readFileSync(path, "utf8").replace('echo ok > "$2"', ":"))
  assert.match(f.run("continue", id).stderr, /Missing answer/)
})

test("Fusion leaves reasoning effort to Copilot on launch and resume", () => {
  const f = fixture()
  for (const model of ["auto", "fusion"]) {
    writeFileSync(
      f.config,
      JSON.stringify({ copilot: { "reviewer-logic": { model } } })
    )
    const result = f.run("start", "copilot", "logic")
    assert.match(result.stdout, /automatic/)
    assert.equal(f.argv().includes("--reasoning-effort"), false)
    assert.equal(f.argv()[f.argv().indexOf("--model") + 1], model)
    const id = result.stdout.split("\n")[0].slice(4)
    writeFileSync(f.config, "{}")
    assert.match(f.run("continue", id).stdout, /automatic/)
    assert.equal(f.argv().includes("--reasoning-effort"), false)
    assert.equal(f.argv()[f.argv().indexOf("--model") + 1], model)
  }
})
