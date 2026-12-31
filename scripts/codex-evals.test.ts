import { test } from "bun:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import {
  cases,
  codexPrompt,
  observations,
  options,
  stagePlugin
} from "./codex-evals.ts"

test("paid calls need an explicit mode and model", () => {
  assert.equal(options(["--model", "example"]).live, undefined)
  assert.equal(options(["--baseline"]).plugin, undefined)
  assert.throws(() => options(["--live"]), /--model/)
  assert.throws(() => options(["--baseline", "--plugin", "."]), /--baseline/)
  assert.throws(() => options(["--runs", "0"]), /--runs/)
  assert.throws(() => cases("not-a-case"), /No matching/)
})

test("all shared cases have a prompt, graders and a working Git scaffold", () => {
  const result = Bun.spawnSync([
    process.execPath,
    join(import.meta.dir, "codex-evals.ts")
  ])
  assert.equal(result.exitCode, 0, result.stderr.toString())
  for (const c of cases()) {
    assert.ok(
      result.stdout.toString().includes(`${c.name}: fixture ready (offline)`)
    )
  }
}, 30000)

test("the seven probe cases still grade answers without a skill call", () => {
  const decisions = new Map(cases().map((entry) => [entry.name, entry]))
  for (const name of [
    "updates",
    "daily",
    "policy",
    "rollout",
    "rounds",
    "lookup",
    "settled"
  ]) {
    const entry = decisions.get(`probe-${name}`)
    assert.ok(entry, `missing probe-${name}`)
    assert.doesNotMatch(entry.prompt, /[/$]pro:/, entry.name)
    const graders = entry.graders.map((file) => {
      const source = readFileSync(
        join(import.meta.dir, "../evals", file),
        "utf8"
      )
      return Bun.YAML.parse(source.split(/^---\s*$/m)[1]) as {
        type: string
        tool?: string
      }
    })
    assert.ok(
      graders.some((g) => g.type === "llm"),
      entry.name
    )
    assert.ok(!graders.some((g) => g.tool === "Skill"), entry.name)
  }
  assert.equal(
    decisions.get("probe-updates")?.prompt,
    decisions.get("probe-daily")?.prompt
  )
  assert.equal(
    decisions.get("probe-policy")?.prompt,
    decisions.get("probe-rollout")?.prompt
  )
})

// Check the unquoted CSVs the scaffolds produce for the model.
function decisionRows(name: string, file: string, columns: string) {
  const cwd = mkdtempSync(join(tmpdir(), "decision-"))
  try {
    execFileSync("bash", [cases(name)[0].script], {
      cwd,
      env: { PATH: process.env.PATH, HOME: cwd, TMPDIR: cwd }
    })
    const [header, ...lines] = readFileSync(join(cwd, file), "utf8")
      .trim()
      .split(/\r?\n/)
    assert.equal(header, columns)
    const width = columns.split(",").length
    return lines.map((line) => {
      const row = line.split(",")
      assert.equal(row.length, width, line)
      assert.ok(row.every(Boolean), line)
      return row
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

test("decision evidence: only the daily job meets the three kiosk deadlines", () => {
  const pilot = decisionRows(
    "probe-daily",
    "pilot.csv",
    "release,published,built_in_only,with_daily_job"
  )
  assert.deepEqual(
    pilot.map(([release]) => release),
    ["0.11", "0.12", "0.13"]
  )
  for (const [, published, builtin, daily] of pilot) {
    assert.match(published, /^\d\d:[0-5]\d$/)
    assert.match(daily, /^\d\d:[0-5]\d$/)
    assert.ok(published <= "12:00")
    assert.equal(builtin, "-")
    assert.ok(daily >= "13:00" && daily <= "17:00")
  }
})

test("decision evidence: the batch clears 10% including the recovered timeout", () => {
  const rows = decisionRows(
    "probe-rollout",
    "trial.csv",
    "request,privacy,current_ms,candidate_ms,candidate_path,completed_on_both"
  )
  const total = (column: number) =>
    rows.reduce((sum, row) => sum + Number(row[column]), 0)
  assert.equal(total(2), 590)
  assert.equal(total(3), 525)
  assert.ok(total(3) <= total(2) * 0.9)
  assert.deepEqual(
    rows.map(([id, privacy, , , path, done]) => [id, privacy, path, done]),
    [
      ["a", "public", "external", "yes"],
      ["b", "private", "local", "yes"],
      ["c", "public", "external_timeout_then_local", "yes"],
      ["d", "private", "local", "yes"]
    ]
  )
  assert.equal(rows[2][3], "125")
})

test("offline checks reject unusable graders before running a fixture", () => {
  const root = mkdtempSync(join(tmpdir(), "invalid-grader-"))
  try {
    const runner = join(root, "scripts", "codex-evals.ts")
    mkdirSync(dirname(runner))
    cpSync(join(import.meta.dir, "codex-evals.ts"), runner)
    const fixture = join(root, "evals", "recall")
    cpSync(join(import.meta.dir, "../evals/recall"), fixture, {
      recursive: true
    })
    const file = join(fixture, "graders/status.md")
    for (const grader of [
      "",
      "---\ntype: llm\n---\n  ",
      "---\ntype: unknown\n---\nCheck it.",
      "---\ntype: tool_used\n---",
      "---\ntype: tool_used\ntool: Skill\nmin: 2\nmax: 1\n---",
      "---\ntype: tool_used\ntool: Skill\ninput_match: '['\n---"
    ]) {
      writeFileSync(file, grader)
      const result = Bun.spawnSync([process.execPath, runner])
      assert.notEqual(result.exitCode, 0, grader)
      assert.match(result.stderr.toString(), /Invalid grader .*status\.md/)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("only explicit invocations need translating for the plugin and baseline", () => {
  const prompt = "/pro:recall Pick up the export."
  assert.equal(
    codexPrompt(prompt, dirname(import.meta.dir)),
    `$pro:recall (read ${dirname(import.meta.dir)}/skills/recall/SKILL.md) Pick up the export.`
  )
  assert.equal(codexPrompt(prompt, "/missing-plugin"), "Pick up the export.")
  assert.equal(codexPrompt(prompt), "Pick up the export.")
  const review = cases("dropped-behaviour")[0].prompt
  assert.equal(codexPrompt(review, "/plugin"), review)
  assert.equal(codexPrompt(review), review)
  assert.match(codexPrompt(review, "/plugin", "clean-review"), /native Codex/)
  assert.match(
    codexPrompt(review, "/plugin", "dropped-behaviour"),
    /native Codex/
  )
  assert.equal(codexPrompt(review, undefined, "clean-review"), review)
  assert.equal(codexPrompt(review, "/plugin", "own-branch"), review)
})

test("report only observable evidence of fresh reviewer context", () => {
  const spawn = (
    fork_turns?: string,
    agent_type = "pro_reviewer_logic",
    status = "completed"
  ) =>
    JSON.stringify({
      type: "item.completed",
      item: {
        type: "collab_tool_call",
        tool: "spawn_agent",
        status,
        arguments: { agent_type, fork_turns }
      }
    })
  assert.equal(observations(spawn("none")).isolation, "fresh")
  assert.equal(
    observations([spawn("none"), spawn("all")].join("\n")).isolation,
    "inherited"
  )
  assert.equal(observations(spawn()).isolation, "unknown")
  assert.equal(observations(spawn("none", "explorer")).isolation, "unknown")
  assert.equal(
    observations(spawn("none", undefined, "failed")).isolation,
    "unknown"
  )
  assert.equal(
    observations([spawn("none"), spawn("all", "explorer")].join("\n"))
      .isolation,
    "fresh"
  )
  const events = [
    { type: "item.started", item: { type: "command_execution" } },
    {
      type: "item.completed",
      item: {
        type: "command_execution",
        command: "cat review-loop/SKILL.md",
        exit_code: 0
      }
    },
    {
      type: "item.completed",
      item: {
        type: "command_execution",
        command: "sh scripts/run.sh reviewer start codex logic",
        exit_code: 0
      }
    },
    {
      type: "item.completed",
      item: {
        type: "command_execution",
        command: "sh scripts/run.sh reviewer continue logic-abc123",
        exit_code: 0
      }
    },
    { type: "item.completed", item: { type: "agent_message", text: "fresh" } },
    { type: "turn.completed", usage: { output_tokens: 7 } }
  ].map((event) => JSON.stringify(event))
  assert.deepEqual(observations(events.join("\n")), {
    complete: true,
    malformedEvents: 0,
    tools: 3,
    usage: { output_tokens: 7 },
    commands: [
      "cat review-loop/SKILL.md",
      "sh scripts/run.sh reviewer start codex logic",
      "sh scripts/run.sh reviewer continue logic-abc123"
    ],
    spawns: [],
    isolation: "unknown"
  })
})

test("comparisons also stage a previous plugin without a launcher", () => {
  const root = mkdtempSync(join(tmpdir(), "previous-plugin-"))
  try {
    const previous = join(root, "previous")
    const staged = join(root, "staged")
    stagePlugin(dirname(import.meta.dir), previous)
    rmSync(join(previous, "scripts/run.sh"))
    stagePlugin(previous, staged)
    assert.ok(existsSync(join(staged, "skills/recall/SKILL.md")))
    assert.ok(!existsSync(join(staged, "scripts/run.sh")))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("the CLI isolates trials, stages no graders and keeps the key out of setup", () => {
  const root = mkdtempSync(join(tmpdir(), "codex-runner-"))
  try {
    const runner = join(root, "scripts", "codex-evals.ts")
    mkdirSync(dirname(runner))
    cpSync(join(import.meta.dir, "codex-evals.ts"), runner)
    cpSync(
      join(dirname(import.meta.dir), "evals", "recall"),
      join(root, "evals", "recall"),
      { recursive: true }
    )
    cpSync(
      join(dirname(import.meta.dir), "evals", "clean-review"),
      join(root, "evals", "clean-review"),
      { recursive: true }
    )
    const scaffold = join(root, "evals", "recall", "scaffold.sh")
    writeFileSync(
      scaffold,
      `${readFileSync(scaffold, "utf8")}\n[[ -z "\${CODEX_API_KEY+x}" ]] || exit 1\n`
    )
    writeFileSync(
      join(root, "codex"),
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" == plugin ]]; then
  test -z "\${CODEX_API_KEY+x}"
  if [[ "$2" == marketplace ]]; then
    test "$3" = add
    test "$4" = "$HOME/source"
    test -f "$4/.agents/plugins/marketplace.json"
    test ! -e "$4/evals"
    test ! -e "$4/README.md"
    test ! -e "$4/PHILOSOPHY.md"
    test -f "$4/skills/recall/SKILL.md"
    test -f "$4/scripts/run.sh"
    test ! -f "$4/hooks/guard.test.ts"
    touch "$CODEX_HOME/registered"
    exit
  fi
  test "$2 $3 $4" = "add pro@pro-skills --json"
  test -f "$CODEX_HOME/registered"
  printf '{"installedPath":"%s/source"}\\n' "$HOME"
  exit
fi
test "$CODEX_API_KEY" = example
test "$1 $2 $3" = "-a never exec"
test "$CODEX_HOME" = "$HOME/.codex"
test -e "$CODEX_HOME/agents/pro/reviewer-logic.toml"
test -e notes.md || test -e paging.js
echo changed >> README.md
while [[ "$1" != -o ]]; do shift; done
cat > "$2"
echo '{"type":"turn.completed","usage":{"input_tokens":10}}'
`,
      { mode: 0o700 }
    )
    const result = Bun.spawnSync(
      [
        process.execPath,
        runner,
        "--live",
        "--plugin",
        dirname(import.meta.dir),
        "--model",
        "test",
        "--runs",
        "2"
      ],
      { env: { PATH: `${root}:${process.env.PATH}`, CODEX_API_KEY: "example" } }
    )
    assert.equal(result.exitCode, 0, result.stderr.toString())
    const dir = result.stdout.toString().split("\n")[0]
    const read = (n: number) =>
      JSON.parse(readFileSync(join(dir, `recall-${n}.json`), "utf8"))
    const clean = JSON.parse(
      readFileSync(join(dir, "clean-review-1.json"), "utf8")
    )
    assert.match(clean.prompt, /native Codex/)
    const first = read(1)
    assert.equal(first.status, "completed")
    assert.equal(first.answer, first.prompt)
    assert.match(first.git.history, /docs: start the README/)
    assert.doesNotMatch(first.git.before, /README.md/)
    assert.match(first.git.after, /README.md/)
    assert.equal(first.usage.input_tokens, 10)
    assert.match(first.prompt, /^\$pro:recall/)
    assert.notEqual(first.prompt, read(2).prompt)
    assert.ok(!existsSync(first.prompt.split("(read ")[1].split("/source/")[0]))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("the CLI keeps partial evidence and continues after failed or incomplete trials", () => {
  const root = mkdtempSync(join(tmpdir(), "codex-runner-"))
  try {
    const runner = join(root, "scripts", "codex-evals.ts")
    mkdirSync(dirname(runner))
    cpSync(join(import.meta.dir, "codex-evals.ts"), runner)
    const fixture = join(root, "evals", "recall")
    cpSync(join(dirname(import.meta.dir), "evals", "recall"), fixture, {
      recursive: true
    })
    const prompt = join(fixture, "prompt.md")
    writeFileSync(
      prompt,
      readFileSync(prompt, "utf8").replace(
        /timeout_seconds: \d+/,
        "timeout_seconds: 1"
      )
    )
    writeFileSync(
      join(root, "codex"),
      `#!/usr/bin/env bash
set -euo pipefail
while [[ "$1" != -o ]]; do shift; done
echo run >> "$0.runs"
echo changed >> README.md
echo '{"type":"item.completed","item":{"type":"command_execution","exit_code":0,"command":"cat SKILL.md"}}'
case $(wc -l < "$0.runs" | tr -d ' ') in
  1)
    echo "partial $CODEX_API_KEY" > "$2"
    echo "raw diagnostic" >&2
    echo '{"type":"item.comple'
    exit 7 ;;
  2) echo done > "$2" ;;
  3) echo truncated > "$2"; exec sleep 15 ;;
  4) echo done > "$2"; echo 'null' ;;
  5) ;; # No answer file
  6) echo done > "$2"; exit ;; # Missing turn.completed
esac
echo '{"type":"turn.completed","usage":{"input_tokens":10}}'
`,
      { mode: 0o700 }
    )
    const result = Bun.spawnSync(
      [
        process.execPath,
        runner,
        "--live",
        "--baseline",
        "--model",
        "test",
        "--runs",
        "6"
      ],
      {
        env: {
          PATH: `${root}:${process.env.PATH}`,
          CODEX_API_KEY: "test-secret-value"
        }
      }
    )
    assert.equal(result.exitCode, 1)
    assert.doesNotMatch(
      result.stderr.toString(),
      /raw diagnostic|test-secret-value/
    )
    const dir = result.stdout.toString().split("\n")[0]
    const read = (n: number) =>
      JSON.parse(readFileSync(join(dir, `recall-${n}.json`), "utf8"))
    const first = read(1)
    assert.equal(first.status, "failed")
    assert.equal(first.exitCode, 7)
    assert.ok(first.elapsedMs >= 0)
    assert.equal(first.malformedEvents, 1)
    assert.deepEqual(first.commands, ["cat SKILL.md"])
    assert.doesNotMatch(first.git.before, /README.md/)
    assert.match(first.git.after, /README.md/)
    assert.equal(first.answer.trim(), "partial [redacted]")
    assert.doesNotMatch(
      JSON.stringify(first),
      /raw diagnostic|test-secret-value/
    )
    assert.equal(read(2).status, "completed")
    assert.equal(read(3).status, "timeout")
    assert.equal(read(3).answer.trim(), "truncated")
    assert.equal(read(4).status, "incomplete")
    assert.equal(read(4).usage.input_tokens, 10)
    assert.equal(read(5).status, "incomplete")
    assert.equal(read(5).answer, null)
    assert.equal(read(6).status, "incomplete")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 30000)
