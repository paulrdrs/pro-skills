// Run: bun run evals:codex. Only --live invokes Codex. See CONTRIBUTING.md.
import { execFileSync, spawnSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"

const ROOT = dirname(import.meta.dir)
const EVALS = join(ROOT, "evals")
const read = (file: string) => readFileSync(file, "utf8")

export function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      case: { type: "string" },
      runs: { type: "string" },
      live: { type: "boolean" },
      model: { type: "string" },
      plugin: { type: "string" },
      baseline: { type: "boolean" }
    }
  })
  const runs = Number(values.runs ?? 1)
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new Error("--runs must be a positive integer")
  }
  if (values.baseline && values.plugin) {
    throw new Error("Choose --baseline or --plugin")
  }
  if (values.live && !values.model) {
    throw new Error("Specify --model for a live run")
  }
  const plugin = values.baseline ? undefined : resolve(values.plugin ?? ROOT)
  return { ...values, runs, plugin }
}

// Offline runs can check the two grader formats we use without calling a model.
function checkGrader(path: string) {
  const [, header, body] =
    read(path).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/) ?? []
  try {
    const data = Bun.YAML.parse(header) as Record<string, unknown>
    if (data.type === "llm" && body.trim()) {
      return
    }
    if (
      data.type === "tool_used" &&
      typeof data.tool === "string" &&
      data.tool.trim()
    ) {
      const {
        min = 1,
        max = Number.MAX_SAFE_INTEGER,
        input_match: pattern
      } = data
      if (
        typeof min !== "number" ||
        typeof max !== "number" ||
        !Number.isSafeInteger(min) ||
        !Number.isSafeInteger(max) ||
        min < 0 ||
        max < min
      ) {
        throw new Error("Invalid tool count range")
      }
      if (pattern !== undefined) {
        if (typeof pattern !== "string" || !pattern.trim()) {
          throw new Error("Expected an input pattern")
        }
        new RegExp(pattern)
      }
      return
    }
    throw new Error(
      "Expected an llm rubric or a tool_used check with a tool name"
    )
  } catch (cause) {
    throw new Error(`Invalid grader ${path}`, { cause })
  }
}

export function cases(name?: string) {
  const paths = [
    ...new Bun.Glob("**/case.yaml").scanSync({ cwd: EVALS })
  ].sort()
  const selected = paths
    .filter((path) => !path.startsWith("results/"))
    .map((path) => {
      const dir = join(EVALS, dirname(path))
      const spec = Bun.YAML.parse(read(join(EVALS, path))) as {
        name: string
        context: { scaffold_script: string }
      }
      const source = read(join(dir, "prompt.md"))
      const [, header, prompt] =
        source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/) ?? []
      const { timeout_seconds: timeout } = Bun.YAML.parse(header) as {
        timeout_seconds: number
      }
      const graders = readdirSync(join(dir, "graders")).filter((file) =>
        file.endsWith(".md")
      )
      for (const file of graders) {
        checkGrader(join(dir, "graders", file))
      }
      if (
        typeof spec.name !== "string" ||
        !/^([a-z0-9]+-)*[a-z0-9]+$/.test(spec.name) ||
        !prompt?.trim() ||
        !Number.isInteger(timeout) ||
        timeout <= 0 ||
        !graders.length
      ) {
        throw new Error(`Invalid eval in ${dir}`)
      }
      return {
        name: spec.name,
        prompt: prompt.trim(),
        timeout,
        script: join(dir, spec.context.scaffold_script),
        graders: graders.map((file) => join(dirname(path), "graders", file))
      }
    })
    .filter((c) => name === undefined || c.name === name)
  if (new Set(selected.map((c) => c.name)).size !== selected.length) {
    throw new Error("Duplicate eval names")
  }
  if (!selected.length) {
    throw new Error(`No matching eval: ${name}`)
  }
  return selected
}

// The CLI receives a text prompt, without the interactive skill picker. Give
// explicitly invoked skills a path too, since they're hidden from discovery.
export function codexPrompt(
  prompt: string,
  plugin?: string,
  scenario?: string
) {
  // The eval shell has neither credentials nor network access.
  if (
    plugin &&
    (scenario === "clean-review" || scenario === "dropped-behaviour")
  ) {
    return `${prompt}\nUse native Codex agents for any independent reads in this sandbox.`
  }
  return prompt.replace(/^\/pro:([a-z-]+)\s+/, (_, name) => {
    const file = plugin && join(plugin, "skills", name, "SKILL.md")
    return file && existsSync(file) ? `$pro:${name} (read ${file}) ` : ""
  })
}

// CLI versions expose different amounts of tool input. A missing field is
// unknown. Don't infer reviewer isolation from the answer, or a tool count.
export function observations(jsonl: string) {
  const commands: string[] = []
  const spawns: { role: string; fork_turns: string; status: string }[] = []
  let usage: unknown
  let tools = 0
  let malformedEvents = 0
  let complete = false
  for (const line of jsonl.trim().split("\n")) {
    if (!line.trim()) {
      continue
    }
    const event = capture(() => JSON.parse(line))
    if (typeof event?.type !== "string") {
      malformedEvents++
      continue
    }
    const { type, item, usage: tokens } = event
    if (type === "turn.completed") {
      complete = true
      usage = tokens
    }
    if (type !== "item.completed") {
      continue
    }
    if (typeof item?.type !== "string") {
      malformedEvents++
      continue
    }
    if (!["agent_message", "reasoning", "plan"].includes(item.type)) {
      tools++
    }
    if (
      item.type === "command_execution" &&
      item.exit_code === 0 &&
      typeof item.command === "string" &&
      (item.command.includes("SKILL.md") ||
        /run\.sh['"]?\s+reviewer\s+(start|continue)\s/.test(item.command))
    ) {
      commands.push(item.command)
    }
    if (item.tool === "spawn_agent") {
      const args = item.arguments ?? item
      spawns.push({
        role: typeof args.agent_type === "string" ? args.agent_type : "unknown",
        status: typeof item.status === "string" ? item.status : "unknown",
        fork_turns:
          typeof args.fork_turns === "string" ? args.fork_turns : "unknown"
      })
    }
  }
  const reviewers = spawns.filter((s) => s.role.startsWith("pro_reviewer_"))
  const isolation = reviewers.some(
    (s) => s.status === "completed" && s.fork_turns === "all"
  )
    ? "inherited"
    : !malformedEvents &&
        reviewers.length &&
        !spawns.some((s) => s.role === "unknown") &&
        reviewers.every(
          (s) => s.status === "completed" && s.fork_turns === "none"
        )
      ? "fresh"
      : "unknown"
  return {
    tools,
    usage,
    commands,
    spawns,
    isolation,
    complete,
    malformedEvents
  }
}

// A failed trial can leave a partial event, a truncated answer or no Git repo.
function capture<T>(readEvidence: () => T) {
  try {
    return readEvidence()
  } catch {
    return null
  }
}

// Both the README and PHILOSOPHY contain worked answers to these cases.
export function stagePlugin(plugin: string, source: string) {
  for (const path of [
    ".agents/plugins",
    "plugin.json",
    "models.json",
    "skills",
    "hooks",
    "agents",
    "codex/agents",
    "scripts/agents.ts",
    "scripts/codex-link.ts"
  ]) {
    cpSync(join(plugin, path), join(source, path), {
      recursive: true,
      filter: (file) => !file.endsWith(".test.ts")
    })
  }
  // Older checkouts invoked Bun directly.
  const launcher = join(plugin, "scripts/run.sh")
  if (existsSync(launcher)) {
    cpSync(launcher, join(source, "scripts/run.sh"))
  }
}

function install(plugin: string, home: string, env: NodeJS.ProcessEnv) {
  const source = join(home, "source")
  stagePlugin(plugin, source)
  const cli = (...args: string[]) =>
    execFileSync("codex", ["plugin", ...args], {
      cwd: home,
      env,
      encoding: "utf8"
    })
  cli("marketplace", "add", source)
  const { installedPath } = JSON.parse(cli("add", "pro@pro-skills", "--json"))
  const agents = join(home, ".codex", "agents")
  mkdirSync(agents, { recursive: true })
  symlinkSync(join(installedPath, "codex", "agents"), join(agents, "pro"))
  return installedPath as string
}

export function run(args: string[]) {
  const opts = options(args)
  const selected = cases(opts.case)
  const key = process.env.CODEX_API_KEY
  if (opts.live && !key) {
    throw new Error("Live runs need CODEX_API_KEY")
  }
  let out: string | undefined
  if (opts.live) {
    mkdirSync(join(EVALS, "results"), { recursive: true })
    out = mkdtempSync(join(EVALS, "results", "codex-"))
    console.log(out)
  }
  for (const c of selected) {
    for (let i = 1; i <= opts.runs; i++) {
      const temp = mkdtempSync(join(tmpdir(), "pro-eval-"))
      try {
        const env = {
          PATH: process.env.PATH,
          HOME: temp,
          CODEX_HOME: join(temp, ".codex"),
          TMPDIR: temp
        }
        mkdirSync(env.CODEX_HOME)
        const plugin =
          opts.live && opts.plugin ? install(opts.plugin, temp, env) : undefined
        const cwd = mkdtempSync(join(temp, "fixture-"))
        execFileSync("bash", [c.script], { cwd, env })
        if (!existsSync(join(cwd, ".git"))) {
          throw new Error(`${c.name}: scaffold must create a Git repo`)
        }
        if (!out || !opts.model) {
          console.log(`${c.name}: fixture ready (offline)`)
          continue
        }
        const git = (...args: string[]) =>
          execFileSync("git", args, {
            cwd,
            env,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"]
          })
        const status = () =>
          git("status", "--porcelain=v2", "--branch", "-uall")
        const history = git("log", "--all", "--format=%H %s")
        const before = status()
        const prompt = codexPrompt(c.prompt, plugin, c.name)
        const answer = join(temp, "answer.md")
        const start = Date.now()
        const trial = spawnSync(
          "codex",
          [
            "-a",
            "never",
            "exec",
            "--ephemeral",
            "-c",
            'shell_environment_policy.exclude=["CODEX_API_KEY"]',
            "--json",
            "--sandbox",
            "workspace-write",
            "-m",
            opts.model,
            "-o",
            answer,
            "-"
          ],
          {
            cwd,
            env: { ...env, CODEX_API_KEY: key },
            input: prompt,
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"],
            timeout: c.timeout * 1000,
            killSignal: "SIGKILL",
            maxBuffer: 32 * 1024 * 1024
          }
        )
        const error = (trial.error as NodeJS.ErrnoException | undefined)?.code
        if (error === "ENOENT" || error === "EACCES") {
          throw new Error(`Cannot launch Codex (${error})`)
        }
        const elapsedMs = Date.now() - start
        const trace = observations(trial.stdout ?? "")
        const text = capture(() =>
          lstatSync(answer).isFile() ? read(answer) : ""
        )
        const after = capture(status)
        let outcome = "completed"
        if (error === "ETIMEDOUT") {
          outcome = "timeout"
        } else if (trial.error || trial.status !== 0) {
          outcome = "failed"
        } else if (
          !trace.complete ||
          trace.malformedEvents ||
          !text?.trim() ||
          after === null
        ) {
          outcome = "incomplete"
        }
        if (outcome !== "completed") {
          process.exitCode = 1
        }
        const result = {
          name: c.name,
          run: i,
          model: opts.model,
          plugin: opts.plugin ?? "baseline",
          status: outcome,
          exitCode: trial.status,
          signal: trial.signal,
          elapsedMs,
          ...trace,
          git: { history, before, after },
          prompt,
          answer: text,
          graders: c.graders
        }
        writeFileSync(
          join(out, `${c.name}-${i}.json`),
          JSON.stringify(
            result,
            (_, value) =>
              key && typeof value === "string"
                ? value.replaceAll(key, "[redacted]")
                : value,
            2
          )
        )
        console.log(
          c.name,
          i,
          outcome,
          result.elapsedMs,
          "ms",
          result.tools,
          "tools",
          result.isolation
        )
      } finally {
        rmSync(temp, { recursive: true, force: true })
      }
    }
  }
}

if (import.meta.main) {
  run(process.argv.slice(2))
}
