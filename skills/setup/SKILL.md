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

In GitHub Copilot, use `/subagents` to choose a `reviewer-*` agent and set its model and effort. Stop here
for Copilot models. The remaining steps apply to Claude Code and Codex.

`models.ts` below is `sh <this skill's folder>/../../scripts/run.sh models`. `<client>` is the one you're running in, `claude` or
`codex`, unless I name the other.

1. **Show what's set.** Run `models.ts show <client>` and give me the result as a table: reviewer, model, effort,
   and which values are mine. A value that isn't marked `(yours)` is the plugin's default and follows its updates.
   If the command says my file can't be used, show me the error and stop. If I already said what to change, skip the
   table here and give me only the final one.
2. **Agree on the change.** If I already said what I want, take it. Otherwise ask what to change, and offer to leave
   everything as it is. If I want no change, stop here.
   - **Claude Code** takes `haiku`, `sonnet`, `opus` or `fable`, and an effort from `low` to `max`. These names
     follow the newest version. Only the plugin's defaults can name an exact one, such as `claude-sonnet-5-6`.
   - **Codex** takes a model id. Offer the ones in `models_cache.json` in the Codex home (`$CODEX_HOME`, or
     `~/.codex`) with `"visibility": "list"`, each with its `supported_reasoning_levels`. If I name a model or
     effort that isn't there, tell me and ask before you save it.
3. **Save it.** Leave out the flag for anything I didn't mention, so it keeps following the default.
   - Change: `models.ts set <client> <reviewer|all> [--model <model>] [--effort <effort>]`
   - Back to the defaults: `models.ts reset <client> [<reviewer>]`, or the whole client without a reviewer
4. **For Codex, relink the reviewers:** `sh <this skill's folder>/../../scripts/run.sh codex-link`. If it fails, tell me
   that the choice is saved but not in use yet, and why.

You're done when the table the last command printed matches what I asked for and, for Codex, the relink succeeded.

### What to give me

- **The final table,** with my values marked.
- **When it applies:** in Claude Code, from the next review. In Codex, in a new session.
