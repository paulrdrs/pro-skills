# Contributing to Pro Skills

Found a case where a skill gave bad advice? A small, reproducible example is a useful contribution.
Include the prompt, the client and model you tried, what happened and what you expected. Replace private
code, customer details and credentials with invented examples. Please leave raw session logs out of issues and PRs.

## Get started

To use the plugin, follow the [installation guide](README.md#install). To work on it, clone the repo and
use the [Bun](https://bun.sh) version pinned in [package.json](package.json).

```sh
git clone https://github.com/paulrdrs/pro-skills.git
cd pro-skills
bun install --frozen-lockfile
bun run test
bun run lint
```

## Try a local change

### Claude Code

Run `claude --plugin-dir "$PWD"` from the repo root. If you already installed the marketplace copy, disable
it while testing to avoid loading the plugin twice. Start a fresh session after editing a skill.
Run `claude plugin validate .` to check the manifests and discoverable skills, agents and hooks.

### Codex

Use temporary Codex and config directories to isolate the marketplace, agent links and reviewer preferences.
Run these commands in the same shell from the repo root.

```sh
export CODEX_HOME="$(mktemp -d)"
export XDG_CONFIG_HOME="$CODEX_HOME/config"
codex plugin marketplace add "$PWD"
codex plugin add pro@pro-skills
sh scripts/run.sh codex-link
codex
```

Codex installs a copy. After editing a skill, reviewer or hook, rerun `codex plugin add pro@pro-skills` and start a new
session. Review the guard in `/hooks`. For native agents with custom models, rerun `sh scripts/run.sh codex-link` after
editing reviewers. Native links without overrides follow the clone directly.
The temporary home has its own settings and may need a separate sign-in. Close the shell to return to your usual setup.

### GitHub Copilot CLI

Run `copilot --plugin-dir "$PWD"` from the repo root and trust the folder, or the guard doesn't run. If you already
installed the marketplace copy, set `COPILOT_PLUGIN_DIR_ONLY=true` for that command to load only the checkout. Start a
fresh session after editing a skill, a reviewer or the guard.

## Add a skill

Start with [PHILOSOPHY.md](PHILOSOPHY.md). Identify a decision the model gets wrong or a preference it
couldn’t infer. Save a small example that can tell you whether the skill helped.

1. Copy the [template](template/SKILL.md) with `cp -r template skills/my-skill`. Replace `my-skill` in the
   folder name and `SKILL.md` frontmatter with the same lowercase, hyphenated name.
2. Decide how the skill starts. Use the table below to configure each client.
3. Describe what the skill may change, when it stops and what the user gets back. Use invented examples.
   Read project conventions from the target repo at runtime.
4. Write helpers in TypeScript that runs on both Node and Bun. Put `<name>.ts` and its `bun:test` file
   `<name>.test.ts` next to `SKILL.md`. Register the helper in [scripts/run.sh](scripts/run.sh) and call it
   through that launcher. See [peer-review](skills/peer-review).
5. Try a realistic request in a fresh session. For an automatic skill, also try a similar request that should
   leave it idle. Add the context, a prompt, and a sample answer to [EXAMPLES.md](EXAMPLES.md). Link the new
   section from the index at the top of that file and the matching group in the [README](README.md#skills).
   Keep eval links in this guide.

| Invocation | Claude Code and Copilot | Codex |
| --- | --- | --- |
| Explicit only | Keep `disable-model-invocation: true` | Copy [recall's agents/openai.yaml](skills/recall/agents/openai.yaml) into the new skill's `agents/` directory |
| Automatic | Remove `disable-model-invocation` | Omit the explicit-only policy |

For automatic skills, describe the requests that should trigger the skill. For explicit skills, describe the
result in one line. If two skills share a procedure, link both to the same reference.
The [agent-writing skill](skills/agent-writing/SKILL.md) covers the trade-offs.

## Change a reviewer

Edit the reviewer instructions in [agents/](agents) and the default models and efforts in [models.json](models.json).
To change only your own models, use [setup](skills/setup) instead.

Then regenerate every client's definitions.

```sh
bun run agents
bun run test
```

Check the changes to Claude frontmatter in `agents/`, the generated TOML in [codex/agents/](codex/agents) and the
generated Copilot agents in [com.github.copilot/agents/](com.github.copilot/agents). Include them all in your
commit. The tests check that the generated files match their sources.

The [launcher](skills/review-loop/reviewer.ts) reads the role body directly. Check
`sh scripts/run.sh reviewer show <client>` with a temporary `XDG_CONFIG_HOME`. For changes to permissions,
try a fresh session and two resumes with each signed-in CLI in a disposable fixture. Check the visible tools
and confirm that only the current proof directory accepts writes, then omit `--proof` and retry.
Copilot stays read-only throughout. Check the actual files as well as the answers.

The two review skills share [reviewer selection](skills/review-loop/references/reviewers.md),
[the brief](skills/review-loop/references/brief-template.md) and
[the checks for each finding](skills/review-loop/references/challenge.md).
If you change these, try both [review-loop](skills/review-loop/SKILL.md) on your own branch and
[peer-review](skills/peer-review/SKILL.md) on someone else's PR.

## Run the evals

Run the same [cases](evals) before and after a skill or model change. Each case has a request in `prompt.md`,
a Git fixture in `scaffold.sh`, and checks in `graders/`. Only run scaffolds and plugin code you trust.
Live runs use your account or API credits. CI checks the fixtures offline. Try Copilot by hand.

We retired the `probe` skill and kept its [decision cases](evals/probe) to check future models.
Try `probe-updates` and `probe-daily` together. The question is identical. Only the kiosks in
`probe-daily` need updates on days when nobody signs in. Score the answer against each case’s evidence.

### Claude Code evals

```sh
bun run evals
bun run evals --runs 5 --case dropped-behaviour
```

Claude Code scores the cases automatically and runs each three times by default.
See [Test plugins with evals](https://code.claude.com/docs/en/plugin-evals) for the format.

### Codex evals

Run `bun run evals:codex` to validate the fixtures offline. For a live run, set `CODEX_API_KEY` for
[Codex exec](https://developers.openai.com/codex/noninteractive/) in your shell and choose a model.
Compare the same request without the plugin, with an earlier checkout, and with your working tree.

```sh
model=gpt-6.3-astra
bun run evals:codex --live --model "$model" --case why --runs 3 --baseline
bun run evals:codex --live --model "$model" --case why --runs 3 --plugin ../previous-checkout
bun run evals:codex --live --model "$model" --case why --runs 3
```

Omit `--case` to run every case. The default is one run per case. Each trial gets a temporary home and
workspace, with the selected plugin's reviewer defaults. The runner leaves hook trust unchanged. It uses
the prompt's timeout. The Claude tool lists and turn limits apply only to Claude Code. For explicit
requests such as `/pro:recall`, the runner names the installed Codex skill and its path. The baseline and any
older plugin that lacks the named skill get the request without the invocation. Make the task clear either way.

Each live trial writes a JSON file under `evals/results/`. Check `status` first. The runner keeps partial
evidence for a failed command (`failed`), a time limit (`timeout`), or missing or malformed output
(`incomplete`). It skips raw stderr, continues the batch, and exits nonzero if any trial failed to complete.
Setup errors stop the batch immediately.

The Codex `clean-review` and `dropped-behaviour` plugin trials explicitly request native reviewers.
Their shell cannot authenticate a child CLI. Test the launcher separately as described above.

Score each completed answer by hand against the graders listed in its JSON file. Use the recorded Git history
to check citations. Compare the before and after Git status for unexpected edits and commits. An unchanged
status alone cannot prove that a run was read-only, especially for files that started untracked. Compare how
often the answers pass, then compare elapsed time, tool counts, and reported token usage. For routing
checks, inspect the recorded commands mentioning `SKILL.md` and reviewer launches. If the CLI omits the
evidence a check needs, mark it unknown. The runner reports reviewer isolation as unknown unless the
native launch events expose `fork_turns`. A launcher command alone cannot prove isolation. No second model grades the answers.

## Change the guard or plugin setup

Test reviewer permission changes with temporary config and cache directories, a disposable Git checkout
and a separate Codex home. Review both Codex hooks in `/hooks`. Compare disabled and enabled launches in each client. Check the returned
reviewer ID on resume, try a mismatched repo and confirm disabling removes only the managed file.
The [permission tests](skills/setup/permissions.test.ts) use a stub CLI and need no account.
When changing path checks, run `bun test skills/setup/permissions.test.ts` on a case-insensitive
macOS volume with a supported Node version. Check that the Node and macOS ACL tests ran.
On case-sensitive volumes, the case alias tests check that differently named siblings stay distinct.

- [hooks/hooks.json](hooks/hooks.json) registers the guard in Claude Code. Copilot reads
  [its own copy](com.github.copilot/hooks/hooks.json). [Codex](hooks/codex.json) registers the same guard
  and a separate `PermissionRequest` handler through `extensions.com.openai.hooks` in [plugin.json](plugin.json).
  Keep all three guard registrations in sync.
  [guard.ts](hooks/guard.ts) routes calls to the Git and reviewer rules. Test both a command that should pass and one
  that should be blocked.
- Claude Code reads [.claude-plugin/](.claude-plugin). Codex uses [plugin.json](plugin.json) and
  [the Codex marketplace](.agents/plugins/marketplace.json). Copilot uses [plugin.json](plugin.json) and Claude Code's
  marketplace. Because that `plugin.json` is an Agent Plugins manifest, Copilot reads agents and hooks only from
  [com.github.copilot/](com.github.copilot). `scripts/manifests.test.ts` checks that the manifests agree on the plugin
  name and version.
- [rules/](rules) contains optional instructions users import themselves. [CLAUDE.md](CLAUDE.md) applies to
  work in this repository.

## Before opening a pull request

Every PR to `main` includes the next minor version in both plugin manifests, even for docs.
Clients cache plugins by version, and a marketplace can sync as soon as the PR merges.

```bash
git fetch https://github.com/paulrdrs/pro-skills.git main &&
  git rebase FETCH_HEAD &&
  bun scripts/bump.ts FETCH_HEAD &&
  git add plugin.json .claude-plugin/plugin.json
```

Include the staged versions in your change. Running the helper again against the same base keeps
the same version. If another PR lands first, GitHub blocks the merge until you update your branch
and `checks` passes again. Repeat the steps above. If versions conflict during the rebase, keep
the versions from `main` in both files, preserve other edits, and finish the rebase before bumping.
Fold the new bump into your commit before pushing.

On the public upstream repo, the `release` job tags the exact commit that passed on `main`.
If the tag already points there, rerunning the job is safe. A conflicting tag fails the job.

Run `bun run lint` for Biome and Markdown checks and `bun run test` for TypeScript and the Bun tests.
The `done` tests need `lsof` on your PATH to check for open files in disposable worktrees.
[Checks](.github/workflows/checks.yml) runs both on PRs and pushes to `main`.
On PRs to `main` and upstream pushes to `main`, it also requires the next minor version in both manifests.
If you changed a skill, tell the reviewer which example shows the difference.

Use a single Conventional Commits subject line of at most 80 characters, without a body or trailers, for example
`fix(peer-review): keep comment anchors inside a diff hunk`. The Git hooks check staged files and commit messages.

Name the branch `<type>/<name>`. The type is the Conventional Commits type of its main change, and the name says
what it changes in lowercase words joined by dashes, for example `fix/comment-anchors`. If a tool created the branch
under another name, such as a worktree's `claude/…` branch, rename it before you push.

If you don’t have write access, [fork the repo](https://github.com/paulrdrs/pro-skills/fork) and add your
fork as a Git remote before you push. The [GitHub CLI](https://cli.github.com/manual/gh_repo_fork) can do
both from your clone with `gh repo fork --remote`.

PRs merge by rebase. Checks runs commitlint on every commit. Leave out GitHub Actions skip directives.
Even one early in the branch can prevent the release tag. Group each change with its tests and docs so a
reviewer could revert it on its own. On your own PR branch, fold fixes into the commit they correct. Replace
`<commit>` with its hash and check that nobody else has pushed to your branch before rewriting it.

```bash
git commit --fixup=<commit>
git fetch https://github.com/paulrdrs/pro-skills.git main &&
  GIT_EDITOR=true GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --no-update-refs FETCH_HEAD &&
  bun scripts/bump.ts FETCH_HEAD --check &&
  git push --force-with-lease
```

If that rebase picked up a new version, repeat the bump and fold it in before pushing.

Use the same format and 80-character limit for the PR title. Explain the problem and the change in the
[PR template](.github/pull_request_template.md). Checks already reports lint and test results.

## AI tools

Use whatever tools you like. You don’t need to disclose them. Be ready to explain your change and answer
review questions.
