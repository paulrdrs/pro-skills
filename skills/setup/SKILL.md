---
name: setup
description: "Choose reviewer models, effort, and when to fold review fixes into earlier commits."
disable-model-invocation: true
---

# Setup

Change only the personal settings I request. If I don't name one, show my Git preference and reviewer models
and ask what to change. Leave the plugin's files alone so my choices survive updates.

## Git preference

Read `git config --global --no-includes --get --default unpushed pro.reviewFixups`. All three clients use this value
for review fixes in every repo.

- `unpushed` (default) folds fixes into earlier commits only on an unpublished branch.
- `never` gives fixes their own commits.
- `always` also allows folding published commits I created locally. A requested push or PR can then require
  a force push with an explicit lease. Keep fixes separate if ownership is uncertain. Explain this before
  offering the option. Select it only if I explicitly opt in.

To save a requested choice, run `git config --global pro.reviewFixups <value>`. To reset an existing setting, run
`git config --global --unset pro.reviewFixups`. Read it back and report the effective value. It applies at the
next review. A preference grants no permission to commit or publish. For Git alone, stop here.

## Reviewer models

Use `sh <this skill's folder>/../../scripts/run.sh` for `run` below. The client is `claude`,
`codex` or `copilot`. Each reviewer uses the current client's CLI unless I pick another.
A route applies across all clients. It uses the chosen CLI's own sign-in, model settings and usage allowance.

1. Run `run reviewer show <client>` for the effective mix. For each CLI in use, run
   `run models show <cli>` to see which model and effort values are mine. Stop and show me any error.
2. If I haven't specified changes, show the table and ask what to change. Save only what I request.
   Use `reviewer-logic`, `reviewer-tests`, `reviewer-docs`, `reviewer-ui`, `reviewer-final` or `all`.
   - `run models route <reviewer|all> <cli|default>` pins a CLI or restores the current client.
   - `run models set <cli> <reviewer|all> [--model <id>] [--effort <effort>]` changes that CLI's choices.
     Claude accepts exact `claude-` IDs and aliases like `sonnet`. For Codex, check visible models and
     supported reasoning levels in `$CODEX_HOME/models_cache.json` (default `~/.codex`).
     For Copilot Fusion, use `--model fusion` alone. Copilot controls the tier and can choose
     different models across reads. Saved effort applies again when you return to a fixed model.
     Confirm unfamiliar choices with me before saving.
   - `run models reset <cli> [<reviewer>]` clears that CLI's overrides for one reviewer or all. Routes stay in place.
3. Check `run reviewer show <client>` again. Report reviewer, CLI, model, effort and my overrides.
   New reviewers pick up changes immediately. Resumed reviewers keep their original choices.

Only for explicitly requested native agents, use Copilot's `/subagents` or relink Codex reviewers
with `run codex-link` and start a new session. Report any relink failure. Native Claude agents use
the client's Agent options and may support fewer model names.
