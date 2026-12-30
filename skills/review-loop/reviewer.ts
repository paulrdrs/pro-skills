// A separate CLI session for each reviewer. Never run from the checkout.

import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { parseArgs } from "node:util"
import { type Choice, parseAgent, readModels } from "../../scripts/agents.ts"
import {
  fusion,
  HARNESSES,
  type Harness,
  merge,
  readPersonal
} from "../setup/models.ts"

import { reviewStatus } from "../setup/permissions.ts"

type State = {
  area: string
  repo: string
  session: string
  client: Harness
  choice: Choice
}
const ROOT = join(import.meta.dirname, "../..")
const HOME = join(
  process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
  "pro-skills",
  "reviewers"
)
const areas = Object.keys(readModels().codex).map((name) =>
  name.slice("reviewer-".length)
)

function selection(client: Harness, area: string) {
  const personal = readPersonal()
  const name = `reviewer-${area}`
  const runtime = personal.runtimes?.[name] ?? client
  const choice = merge(readModels(), personal, runtime)[name]
  if (!choice) {
    throw new Error("Missing reviewer model")
  }
  return {
    client: runtime,
    choice,
    custom: Boolean(personal.runtimes?.[name] || personal[runtime]?.[name])
  }
}

const fail = (message: string): never => {
  throw new Error(message)
}

// The proof folder's real path. The names are the ones the plugin's guard accepts.
function proofDir(path: string | undefined, area: string, repo: string) {
  if (!path) {
    return undefined
  }
  const real = realpathSync(path)
  const named = new RegExp(`/__review_tmp__/${area}-[a-zA-Z0-9]{8}$`).test(real)
  // Reject patterns before either CLI interprets user paths as permission rules.
  if (/[?*{}[\]\\\r\n]/.test(real)) {
    fail("Unsafe proof path")
  }
  if (
    !named ||
    !real.startsWith(`${repo}/`) ||
    !lstatSync(path).isDirectory() ||
    !lstatSync(dirname(path)).isDirectory() ||
    basename(dirname(path)) !== "__review_tmp__"
  ) {
    fail(
      `--proof must be <checkout>/__review_tmp__/${area}-XXXXXXXX, not ${path}`
    )
  }
  return real
}

function run(command: string, args: string[], dir: string, input: string) {
  // Keep the CLI in a stable, empty directory for resume. Never run from the checkout.
  const cwd = join(dir, "work")
  const out = spawnSync(command, args, {
    cwd,
    input,
    encoding: "utf8",
    maxBuffer: 1 << 28
  })
  writeFileSync(
    join(dir, "last-run.log"),
    `${out.stdout ?? ""}\n--- stderr\n${out.stderr ?? ""}`
  )
  if (out.error || out.status !== 0) {
    const why = out.error?.message ?? `exit ${out.status}`
    fail(`${command} failed (${why}), log in ${dir}/last-run.log`)
  }
  return out.stdout
}

const disconnected = [
  "--disable",
  "apps",
  "--disable",
  "plugins",
  "--disable",
  "hooks"
]

// mcp list lacks exec's --ignore-user-config. Give it an empty home in
// the same working directory to check for servers from other layers.
// The listing can include secrets. Never log it or pass it to the reviewer.
function checkServers(dir: string) {
  const home = mkdtempSync(join(dir, "probe-"))
  try {
    const probe = spawnSync(
      "codex",
      ["mcp", "list", "--json", ...disconnected],
      {
        env: { ...process.env, CODEX_HOME: home },
        cwd: join(dir, "work"),
        encoding: "utf8"
      }
    )
    if (probe.status !== 0) {
      fail("Cannot check Codex MCP servers")
    }
    let servers: unknown
    try {
      servers = JSON.parse(probe.stdout)
    } catch {
      fail("Cannot check Codex MCP servers")
    }
    if (
      !Array.isArray(servers) ||
      servers.some((server) => server?.enabled !== false)
    ) {
      fail("Cannot isolate Codex MCP servers")
    }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

function codex(
  choice: Choice,
  state: State,
  dir: string,
  prompt: string,
  proof?: string
) {
  checkServers(dir)
  const answer = join(dir, "answer.md")
  writeFileSync(answer, "")
  const config = {
    model_reasoning_effort: choice.effort,
    // Set these only in sandboxed shells. The authenticated CLI and MCP probe
    // must never use reviewer-controlled storage for their own temporary files.
    ...(proof && {
      "shell_environment_policy.set.TMPDIR": proof,
      "shell_environment_policy.set.TMP": proof,
      "shell_environment_policy.set.TEMP": proof,
      // zsh uses a filename prefix of its own for heredocs.
      "shell_environment_policy.set.TMPPREFIX": join(proof, "zsh")
    }),
    approval_policy: "never",
    web_search: "disabled",
    "agents.enabled": false,
    "skills.include_instructions": false,
    "features.memories": false,
    "features.image_generation": false,
    "features.request_permissions_tool": false,
    default_permissions: "review",
    "permissions.review.network.enabled": false
  }
  // An inline TOML table keeps the entire path (including dots) a single key.
  // workspace-write would also grant the launcher's working directory.
  const grant = proof ? `, ${JSON.stringify(proof)} = "write"` : ""
  const filesystem = `permissions.review.filesystem={ ":root" = "read"${grant} }`
  const out = run(
    "codex",
    [
      "exec",
      ...(state.session ? ["resume"] : []),
      // Ignoring user config alone leaves account connectors enabled. Apply on resume too.
      ...disconnected,
      ...[
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--json",
        "-m",
        choice.model,
        "-o",
        answer
      ],
      "-c",
      filesystem,
      ...Object.entries(config).flatMap(([key, value]) => [
        "-c",
        `${key}=${JSON.stringify(value)}`
      ]),
      ...(state.session ? [state.session] : []),
      "-"
    ],
    dir,
    prompt
  )
  const started = out
    .split("\n")
    .find((line) => line.includes('"thread.started"'))
  return {
    session: JSON.parse(started ?? "{}").thread_id,
    answer: readFileSync(answer, "utf8")
  }
}

function claude(
  choice: Choice,
  state: State,
  dir: string,
  prompt: string,
  proof?: string
) {
  const settings = {
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      autoAllowBashIfSandboxed: true,
      allowUnsandboxedCommands: false,
      filesystem: {
        allowWrite: proof ? [proof] : [],
        denyWrite: [realpathSync(HOME)]
      }
    }
  }
  // Explicit Bash preapproval could also cover commands excluded from the sandbox.
  const allowed = ["Read", "Grep", "Glob"]
  const out = run(
    "claude",
    [
      ...["-p", "--output-format", "json", "--setting-sources", ""],
      ...["--model", choice.model, "--effort", choice.effort],
      ...[
        "--permission-mode",
        "dontAsk",
        "--strict-mcp-config",
        "--settings",
        JSON.stringify(settings)
      ],
      ...(state.session ? ["--resume", state.session] : []),
      "--tools",
      "Read,Grep,Glob,Bash",
      ...["--allowedTools", allowed.join(",")]
    ],
    dir,
    prompt
  )
  const result = JSON.parse(out)
  if (result.is_error) {
    fail(`claude: ${result.result}`)
  }
  return {
    session: result.session_id as string,
    answer: result.result as string
  }
}

function copilot(choice: Choice, state: State, dir: string, prompt: string) {
  const out = run(
    "copilot",
    [
      "--disable-builtin-mcps",
      "--no-custom-instructions",
      "--no-ask-user",
      "--no-auto-update",
      "--available-tools",
      "view",
      "glob",
      "rg",
      "--model",
      choice.model,
      ...(fusion("copilot", choice.model)
        ? []
        : ["--reasoning-effort", choice.effort]),
      "--output-format",
      "json",
      state.session
        ? `--resume=${state.session}`
        : `--session-id=${randomUUID()}`
    ],
    dir,
    prompt
  )
  let answer = ""
  let session = ""
  for (const line of out.trim().split("\n")) {
    const event = JSON.parse(line)
    if (event.type === "assistant.message") {
      answer = event.data.content
    }
    if (event.type === "result" && event.exitCode === 0) {
      session = event.sessionId
    }
  }
  return { session, answer }
}

const clients = { codex, claude, copilot }

// Compare filesystem identities so case and symlink aliases cannot hide
// a checkout ancestor. Check before mkdir as well as after it.
function checkCache(repo: string) {
  const checkout = lstatSync(repo, { bigint: true })
  let current = HOME
  while (true) {
    try {
      current = realpathSync(current)
      const entry = lstatSync(current, { bigint: true })
      if (entry.dev === checkout.dev && entry.ino === checkout.ino) {
        fail("Keep launcher state outside the checkout")
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error
      }
    }
    const parent = dirname(current)
    if (parent === current) {
      return
    }
    current = parent
  }
}

function main(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      repo: { type: "string" },
      prompt: { type: "string" },
      proof: { type: "string" }
    }
  })
  const [command, key, area] = positionals
  const client = key as Harness
  const validClient = HARNESSES.includes(client)
  if (command === "show" && validClient) {
    console.log(reviewStatus(client))
    for (const role of areas) {
      const picked = selection(client, role)
      console.log(
        `${role}: ${picked.client} ${picked.choice.model} ${picked.choice.effort}${picked.custom ? " (yours)" : ""}`
      )
    }
    return
  }
  if (!values.prompt || !values.repo) {
    throw new Error("Expected --repo and --prompt")
  }
  const repo = realpathSync(values.repo)
  if (!lstatSync(repo).isDirectory()) {
    throw new Error("Invalid checkout")
  }
  if (!isAbsolute(HOME)) {
    fail("Use an absolute cache path")
  }
  checkCache(repo)
  mkdirSync(HOME, { recursive: true, mode: 0o700 })
  checkCache(repo)
  let state: State
  let dir: string
  if (
    command === "start" &&
    positionals.length === 3 &&
    validClient &&
    areas.includes(area)
  ) {
    state = { area, repo, session: "", ...selection(client, area) }
    dir = mkdtempSync(join(HOME, `${area}-`))
  } else if (
    command === "continue" &&
    positionals.length === 2 &&
    /^[a-z]+-[a-zA-Z0-9]{6}$/.test(key)
  ) {
    dir = join(HOME, key)
    if (!lstatSync(dir).isDirectory()) {
      throw new Error("Invalid session directory")
    }
    state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"))
    if (
      !state.session ||
      !areas.includes(state.area) ||
      !key.startsWith(`${state.area}-`) ||
      !HARNESSES.includes(state.client) ||
      state.repo !== repo
    ) {
      throw new Error("Invalid reviewer state or checkout")
    }
  } else {
    throw new Error("Expected start <client> <area> or continue <id>")
  }
  const lock = join(dir, "active")
  mkdirSync(lock)
  try {
    launch(state, dir, values.prompt, values.proof)
  } finally {
    rmdirSync(lock)
  }
}

function launch(state: State, dir: string, brief: string, assignment?: string) {
  const { repo } = state
  if (state.client === "copilot" && assignment !== undefined) {
    throw new Error("Copilot reviewers are read-only")
  }
  const proof = proofDir(assignment, state.area, repo)
  const cwd = join(dir, "work")
  mkdirSync(cwd, { recursive: true, mode: 0o700 })
  if (!lstatSync(cwd).isDirectory()) {
    fail("Invalid working directory")
  }
  if (proof) {
    // Reserve even failed attempts. A retry must get a fresh assignment.
    // Also cover a renamed directory or another spelling on case-insensitive filesystems.
    const { dev, ino, birthtimeNs } = lstatSync(proof, { bigint: true })
    // Ask the filesystem which old paths now name this directory.
    // The volume may fold case or normalize Unicode differently from JS.
    for (const entry of readdirSync(dir)) {
      if (!entry.startsWith("directory-")) {
        continue
      }
      const previous = readFileSync(join(dir, entry), "utf8")
      const current = statSync(previous, {
        bigint: true,
        throwIfNoEntry: false
      })
      if (current?.dev === dev && current.ino === ino) {
        fail("EEXIST: a previous proof path resolves to this directory")
      }
    }
    writeFileSync(join(dir, `directory-${dev}-${ino}-${birthtimeNs}`), proof, {
      flag: "wx"
    })
  }
  const role = parseAgent(
    readFileSync(join(ROOT, "agents", `reviewer-${state.area}.md`), "utf8")
  )
  const prompt = [
    role.body,
    "Review only. Use local files only. No delegation, connected services or network.",
    `Checkout or evidence directory: ${repo}. You start outside it.`,
    ...(state.client === "claude"
      ? [
          "Use one Bash read per call. Quote paths and revisions literally, as in git -C '<checkout>' show '<commit>:<path>'. Variable assignments, git -c and pipelines can be denied. Use Grep for local searches. If Git is blocked, request the pinned diff."
        ]
      : []),
    proof
      ? [
          `Only write to ${proof}. Use printf and a simple name like check.test.js for scratch files.`,
          "Quote every path as a literal shell argument, including embedded quotes. If the brief permits Jest, run from the package with --runInBand --no-watchman --cacheDirectory='<proof>/cache' --runTestsByPath '<test>'. Use this round’s proof path.",
          "For pnpm use pnpm exec jest only after verifying the package manager version and Jest binary are available offline. Otherwise report the blocker. Check that the intended test ran."
        ].join(" ")
      : "Read only. No writes or tests.",
    readFileSync(brief, "utf8")
  ].join("\n\n")
  const { choice } = state
  const { session, answer } = clients[state.client](
    choice,
    state,
    dir,
    prompt,
    proof
  )
  if (
    typeof session !== "string" ||
    !session ||
    (state.session && session !== state.session) ||
    !answer?.trim()
  ) {
    throw new Error(
      `Missing answer or unexpected reviewer session. Check ${dir}/last-run.log`
    )
  }
  if (!state.session) {
    writeFileSync(
      join(dir, "state.json"),
      JSON.stringify({ ...state, session }),
      { flag: "wx", mode: 0o600 }
    )
  }
  console.log(
    `id: ${basename(dir)}\nmodel: ${choice.model}, ${choice.effort} (${state.client})\n\n${answer.trim()}`
  )
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
