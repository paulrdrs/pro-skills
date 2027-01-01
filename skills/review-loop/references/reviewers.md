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

## Launching

Use the installed plugin's launcher unless I explicitly choose another method. Keep GitHub and all
other service calls with the agent running the review. Never run a launcher from the PR under review.
In the commands below, `run` means `/bin/sh <absolute installed plugin root>/scripts/run.sh`. Use the resolved path, without `..`.
Use the current client (`claude`, `codex` or `copilot`) as `<client>`, even for a mixed team.

1. Run `run reviewer show <client>`. Tell me which reviewers you picked and why, a line each.
   Use the printed `Launcher` prefix in place of `run reviewer` below. If permissions are stale or unavailable,
   suggest setup once and use ordinary approvals. Never change permissions during a review.
   If nothing is marked `(yours)` and I haven't specified a mix, mention once per conversation that
   `/pro:setup` (`$pro:setup` in Codex) can change the models and effort. Keep going.
2. Write a separate brief per reviewer. Use absolute paths and the same checkout for the whole review.
   Without a checkout, use a dedicated scratch directory of pinned evidence as `<repo>`.
   For reviewers running on Copilot, always review statically. They have no shell or Git.
   Include the pinned diff and relevant base and tip files in their brief if they can't read them directly.
3. Start each reviewer in parallel, one command each. Use the short area name (`logic`, `tests`,
   `docs`, `ui` or `final`). Save the printed `id:` with its answer.
   - `run reviewer start <client> <area> --repo <repo> --prompt <brief>`
   - `run reviewer continue <id> --repo <repo> --prompt <round-file>` for every later read, including the final reviewer's second read.
   - Append `--proof <fresh-directory>` whenever the brief permits tests. Omit it for static reads, including on resume.

Run each command alone from the checkout root. For automatic approval use simple absolute paths without
spaces, quotes or shell operators. Create a private folder with `mktemp -d` under the system
temporary directory or Claude's scratchpad, outside the checkout.
Create every brief and follow-up file there as a fresh `.md` or `.txt` file with mode `0600`.
For shell writes, set `umask 077` in the same subshell before creating the file.
If a writing tool sets a different mode, run `chmod 600` on that file before launching.
Use the canonical brief path (`pwd -P` in that folder) so no symlinks need to be followed.
In Codex request execution outside the sandbox for authentication without requesting a persistent rule.
For a separate evidence directory or unsupported paths, use normal client permissions.
Each CLI needs network access for sign-in and model calls. Request permission if needed.
If the launcher rejected your own malformed input before starting a reviewer, correct it and
retry once. For example, replace a mistyped proof path with a fresh allocation and update the
brief. Keep the same reviewer ID on resume. For any other failure, including an unavailable
model, denied access or uncertainty about whether a reviewer started, stop and show me the
error. Never switch models or launch methods on your own.

Give each new reviewer only the neutral brief, its area and any permitted proof path. Keep the parent conversation
and other reviewers' conclusions out of its context, including for the final pass. If isolation is unavailable,
stop and explain the limitation. Launch them all at once and record each agent's id.
Continue the same reviewer for later reads. If an area reviewer becomes unavailable, give its replacement
the full neutral brief for the current range. Send earlier findings and declines only after its independent
read. Combine both responses as one round. If the final reviewer becomes unavailable, stop and tell me.

Working files (briefs, round notes, drafts, archived proofs) go in a folder outside the repo, here called the
scratchpad: the session's scratchpad in Claude Code, a fresh folder under `$TMPDIR` in Codex and Copilot.

### Native agents only on explicit request

Native agents may inherit connected tools. Explain this before using them. Native settings apply here.
Use the same brief and isolation rules. Stop if a requested mix can't be honored.

- **Claude Code:** run `run models show claude`. Pass each value marked `(yours)` as `model` or `effort`.
  Stop if the client cannot accept a value, including exact IDs unsupported by `Agent`.
  Use one `Agent` call per reviewer, `subagent_type` set to `pro:<agent>`, all in one message, in the
  background. Continue one with `SendMessage` to its id.
- **Codex:** one `spawn_agent` per reviewer with `fork_turns: "none"` and `agent_type` set to `pro_<agent>`.
  Wait for them all. Continue an idle reviewer with `followup_task` to its id. Keep reviewers open until the review
  ends. If the `pro_reviewer_*` agents are unavailable, stop and tell me how to
  [link the reviewers](../../../README.md#chatgptcodex).
- **Copilot:** one `task` call per reviewer, `agent_type` set to `pro:<agent>` and `mode` to `background`, all in one
  message, then wait for them all. Continue one with `write_agent` to its id, and read its answer with `read_agent`.

## Allocate proof directories

When tests are permitted, the agent running the review creates a fresh directory for each reviewer in each round.
From the checkout root (or package if required for test discovery), check that `__review_tmp__` is absent
or a real directory. Refuse symlinks. For example, for the logic reviewer run
`mkdir -p __review_tmp__ && mktemp -d __review_tmp__/logic-XXXXXXXX`.
Use the reviewer's area (`logic`, `tests`, `ui`, `docs`, or `final`) and exactly eight Xs, which `mktemp` replaces
with letters and digits. Never make up the name, such as `logic-round2`. The launcher rejects it.
Put the absolute path in that reviewer's brief or round file. If allocation fails, keep the review static and
report what couldn't be tested. For static reviews, replace the brief's “Running code” section with
“Read only. No tests or writes.”

The launcher checks the path and area and rejects a proof path used earlier in the session.
The guard checks names and symlinks for identified native reviewers. Neither can tell who made the directory.
Use only the current assignment (the brief in round 1, the round file after that) for scratch files and logs.
Keep the scratchpad of the agent running the review separate from proof directories.

## While they run

- Reviewers share the checkout. Use read-only git commands. Run only the targeted tests the brief permits.
  No installs, network or `gh`. The plugin guard can catch mistakes by identified native reviewers.
  Launched reviewers rely on their own CLI settings. Never assume a hook runs in a child session.
- Archive and remove only this round's proof files and allocated directories after all reviewers finish.
- Don't switch, amend or rebase the branch while any reviewer may be reading.
- If a reviewer waits on a permission prompt, tell me at once: it doesn't move until I answer.
- If Git reads are blocked, supply the pinned diff and any needed files from those commits.
  Continue the same reviewer read-only to finish the read. Never reuse a proof directory.
- If unexpected changes appear, stop the reviewers and report the paths and diff. Preserve concurrent edits.
  Only undo changes you can attribute entirely to a reviewer, and only with permission. Leave uncertain edits alone.

## Runs are targeted

When tests are allowed, give reviewers the targeted runner syntax and any limits. Let them choose
relevant existing unit tests within those limits. Reserve scratch tests for cases the existing tests miss.
A command allowlist still applies. Read-only reviewers run no tests.

Give the working directory for the project's runner. Before prescribing a command, verify that
the runner and the project's pinned package manager are already available offline. Corepack can
download a missing version even for a version check. If unsure, report the check as blocked.

For Jest, disable Watchman and keep the cache in the current proof directory. In pnpm projects,
start in the package so Corepack sees its pin. Use `pnpm exec jest` to avoid a same-named script.
Substitute absolute paths in each brief and on every resume. Quote each path as a literal shell
argument. In POSIX shells, single-quote it and replace each embedded `'` with `'\''`.

```sh
cd '<package>' && pnpm exec jest --runInBand --no-watchman --cacheDirectory='<proof>/cache' --runTestsByPath '<test>'
```

The agent running the review starts with targeted checks and follows the repo's required checks.
It can run the full suite locally when needed and authorized. Before relying on CI, verify what it covers.
Report anything left unverified.

Examples of targeted runs include one scratch test, the test files for the modules a fix touched, lint and format on
the changed files. Use the repo's runner in its targeted form, such as `bun test <file>`,
`vitest run <file>` / `vitest related <file>`, or `jest --findRelatedTests <file>`.
