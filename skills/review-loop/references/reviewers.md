# Picking and running reviewers

Shared by `pro:review-loop` and `pro:peer-review`.

## How many

Decide by the files the change touches (`git diff --stat <base>..<tip>`). In a source file, read the diff for changed
logic (new conditions, handlers, data flow) before calling it a style or layout change.

| The change | Reviewers |
| --- | --- |
| Only docs, some describing how code behaves | `reviewer-logic` alone, checking them against the code |
| Only other docs, only tests, or only styles, icons and layout with unchanged logic | 1 area reviewer |
| Anything else | `reviewer-logic` and 1 area reviewer |
| Touches sign-in, credentials or tokens, permissions, payments, sync, data deletion, or the database's tables and migrations | `reviewer-logic` (with security) and 2 area reviewers, then `reviewer-final` |

A change that fits more than one row takes the row with more reviewers, or `reviewer-logic`'s row where both have one.
If unsure, choose the same way.

## Which areas

| Agent | Reads |
| --- | --- |
| `reviewer-logic` | Behaviour and correctness, beyond the diff; docs that describe how code behaves; security in the last row |
| `reviewer-tests` | Tests that don't test what they claim; behaviour with no test |
| `reviewer-docs` | Wiring, config, generated files, docs, comments, the repo's rules |
| `reviewer-ui` | Accessibility, look, terminal output, user-facing copy |
| `reviewer-final` | The whole change, fresh, issues only |

The area reviewers are `reviewer-tests`, `reviewer-docs` and `reviewer-ui`. In Claude Code and Copilot an agent is
`pro:<agent>` (`pro:reviewer-logic`); in Codex it's `pro_<agent>` with underscores (`pro_reviewer_logic`).

- **A lone area reviewer** is the one for what changed: other docs → `reviewer-docs`, tests → `reviewer-tests`, styles and
  layout → `reviewer-ui`.
- **The area reviewer beside `reviewer-logic`** takes the area that fits the change best: `reviewer-ui` for a web app or a
  CLI's output, `reviewer-tests` when behaviour changed, `reviewer-docs` for config or docs-heavy changes. Name the
  areas left out in every brief, so each reviewer knows nobody else covers them.
- **At most one `reviewer-final` per review.** It's never replaced and never doubled: a later read continues the
  same agent.

Each agent's model and effort come from the harness in use: the plugin's `models.json` holds one list per harness,
written into that harness's agent definitions. I can change them, with the `setup` skill or in Copilot's `/subagents`:

Before the first round in Claude Code or Codex, run
`sh <the review skill's folder>/../../scripts/run.sh models show <claude|codex>` for the current client.
If the output has no `(yours)` marks and I haven't specified a reviewer mix, include a tip when announcing
reviewers. Suggest `/pro:setup` in Claude Code or `$pro:setup` in Codex to choose models and effort.
Mention it once per conversation and keep going.

- **Claude Code:** pass each value marked `(yours)` as that reviewer's `model` or `effort` in its `Agent` call.
  Leave unmarked values out. If the command fails, stop and show me the error.
- **Codex:** the linked reviewers already carry my choices. Pass nothing. If the lookup fails, skip the tip.
- **Copilot:** it applies my `/subagents` choices itself. Pass nothing.

Don't override them otherwise. Follow any other mix I ask for exactly. If a reviewer's model isn't available, stop and
tell me rather than use another one.

Before launching, tell me which reviewers you picked and why, a line each.

## Launching

Give each new reviewer only the neutral brief, its area and any permitted proof path. Keep the parent conversation
and other reviewers' conclusions out of its context, including for the final pass. If isolation is unavailable,
stop and explain the limitation. Launch them all at once and record each agent's id.
Continue the same reviewer for later reads. If an area reviewer becomes unavailable, give its replacement
the full neutral brief for the current range. Send earlier findings and declines only after its independent
read. Combine both responses as one round. If the final reviewer becomes unavailable, stop and tell me.

- **Claude Code:** one `Agent` call per reviewer, `subagent_type` set to `pro:<agent>`, all in one message, in the
  background. Continue one with `SendMessage` to its id.
- **Codex:** one `spawn_agent` per reviewer with `fork_turns: "none"` and `agent_type` set to `pro_<agent>`.
  Wait for them all. Continue an idle reviewer with `followup_task` to its id. Keep reviewers open until the review
  ends. If the `pro_reviewer_*` agents are unavailable, stop and tell me how to
  [link the reviewers](../../../README.md#chatgptcodex).
- **Copilot:** one `task` call per reviewer, `agent_type` set to `pro:<agent>` and `mode` to `background`, all in one
  message, then wait for them all. Continue one with `write_agent` to its id, and read its answer with `read_agent`.

Keep GitHub and other service calls with the agent running the review. Pass reviewers the context
they need. If using a separate Codex CLI launcher, start in a fresh directory outside the checkout.
Pass `--skip-git-repo-check --ignore-user-config --disable apps --disable plugins` on both
`exec` and `exec resume`. Ignoring user config alone leaves apps on. Check for MCP servers from
other config layers. Keep the reviewer read-only unless the launcher grants access to the current
proof directory and drops access to previous ones each round.

Working files (briefs, round notes, drafts, archived proofs) go in a folder outside the repo, here called the
scratchpad: the session's scratchpad in Claude Code, a fresh folder under `$TMPDIR` in Codex and Copilot.

## Allocate proof directories

When tests are permitted, the agent running the review creates a fresh directory for each reviewer in each round.
From the checkout root (or package if required for test discovery), check that `__review_tmp__` is absent
or a real directory. Refuse symlinks. For example, for the logic reviewer run
`mkdir -p __review_tmp__ && mktemp -d __review_tmp__/logic-XXXXXXXX`.
Use the reviewer's area (`logic`, `tests`, `ui`, `docs`, or `final`) and exactly eight Xs, which `mktemp` replaces
with letters and digits. Never make up the name, such as `logic-round2`: the guard blocks writes to it.
Put the absolute path in that reviewer's brief or round file. If allocation fails, keep the review static and
report what couldn't be tested. For static reviews, replace the brief's “Running code” section with
“Read only. No tests or writes.”

The guard checks the directory name, area and symlinks. It cannot identify which session created a directory.
Use only the current assignment (the brief in round 1, the round file after that) for scratch files and logs.
Keep the scratchpad of the agent running the review separate from proof directories.

## While they run

- Reviewers share the checkout. Use read-only git commands. Run only the targeted tests the brief permits.
  No installs, network or `gh`. The guard catches common mistakes but cannot enforce isolation. Copilot needs
  a trusted folder. Codex requires trust in `/hooks` and a reviewer with plugins disabled may still
  lack the guard.
- Archive and remove only this round's proof files and allocated directories after all reviewers finish.
- Don't switch, amend or rebase the branch while any reviewer may be reading.
- If a reviewer waits on a permission prompt, tell me at once: it doesn't move until I answer.
- If unexpected changes appear, stop the reviewers and report the paths and diff. Preserve concurrent edits.
  Only undo changes you can attribute entirely to a reviewer, and only with permission. Leave uncertain edits alone.

## Runs are targeted

When tests are allowed, give reviewers the targeted runner syntax and any limits. Let them choose
relevant existing unit tests within those limits. Reserve scratch tests for cases the existing tests miss.
A command allowlist still applies. Read-only reviewers run no tests.

The agent running the review starts with targeted checks and follows the repo's required checks.
It can run the full suite locally when needed and authorized. Before relying on CI, verify what it covers.
Report anything left unverified.

Examples of targeted runs include one scratch test, the test files for the modules a fix touched, lint and format on
the changed files. Use the repo's runner in its targeted form, such as `bun test <file>`,
`vitest run <file>` / `vitest related <file>`, or `jest --findRelatedTests <file>`.
