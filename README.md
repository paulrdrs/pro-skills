# Pro Skills

Pro as in Project, not as in Professional.

![A programmer works by lamplight in a small apartment above the sleeping city.](assets/banner.png)

These are the skills I use on my side projects, updated for the latest frontier models.

I want a second pair of eyes on a two-line change, especially if I wrote it at 1 a.m. When I come back
a month later and ask why I made that change, I want to know what I wrote down and what the model inferred.

Whenever I try a new model, I look for [instructions I can delete](PHILOSOPHY.md).

[Claude Code](#claude-code) · [ChatGPT/Codex](#chatgptcodex) · [GitHub Copilot CLI](#github-copilot-cli) ·
[All 12 skills](#skills)

## Where was I? Better [`recall`](skills/recall)

You open your laptop after dinner. The last note you left yourself says “build the CSV export and
document it.” You’re pretty sure you did half of that.

Run `/pro:recall` in Claude Code or Copilot, or `$pro:recall` in Codex.
It checks the conversation history it can reach against Git and the files on disk.
In [this example](evals/recall), the answer fits in two lines.

> You committed the CSV export in `export.js`. The README still only has a title.\
> Next, add one example command and the row it prints.

## 45 seconds? I wonder [`why`](skills/why)

“Why does sync wait 45 seconds before retrying? Can we cut it to five?”

`why` follows the setting through [Git history](evals/why), even after a rename.

> Sync used to wait 30 seconds for a lock to expire, plus 15 in case the clocks disagreed.
> We removed the lock but kept the delay. Before cutting it to five seconds, check what
> happens when two syncs retry at once.

## One last [`review-loop`](skills/review-loop) before I push

You limit how many payment reminders go out at once. Both tests pass. You tell the agent, “Open a PR.”

Before it pushes, `review-loop` checks [who gets an email](evals/dropped-behaviour).

> You reused the overdue list from the finance report. It includes disputed invoices.
> Now you’re asking customers to pay bills they’ve already challenged.

The agent fixes the reminder list to skip disputed invoices, adds a regression test, and gets the fix reviewed before
opening the PR.

## My turn to [`peer-review`](skills/peer-review)

Sam sends you a PR. Paste the link after the command.

| Client | Example |
| --- | --- |
| Claude Code or Copilot | `/pro:peer-review https://github.com/example/shop/pull/42` |
| Codex | `$pro:peer-review https://github.com/example/shop/pull/42` |

> `cart.js:18` · could we handle an empty cart here? `items[0].price` throws when I remove the last item.

You pick the comments. Nothing goes on the PR until you say so.

## Install

You’ll need Git, your client’s CLI and one runtime for the guard and helpers.
[Node.js](https://nodejs.org/) (22.18+ on 22.x, or 24.3 and up) or [Bun](https://bun.sh/docs/installation)
will work. Run the commands below in Bash or Zsh on macOS or Linux.

### Claude Code

```bash
claude plugin marketplace add paulrdrs/pro-skills
claude plugin install pro@pro-skills --scope user
```

Start a new session. Check `/skills` for `pro:` skills and `/agents` for `pro:reviewer-*`.

<details>
<summary>Optional Claude Code settings</summary>

To run Git commands such as `rebase --continue` without opening an editor, set `GIT_EDITOR` and
`GIT_SEQUENCE_EDITOR` to the string `"true"` under `env` in `~/.claude/settings.json`. Otherwise the guard
asks the agent to set them per command.

To import individual [rules](rules) into every Claude Code session, clone the repo and add one line per rule
to `~/.claude/CLAUDE.md`, for example `@/path/to/pro-skills/rules/git.md`.

</details>

### ChatGPT/Codex

```bash
(
  set -eo pipefail
  codex plugin marketplace add paulrdrs/pro-skills
  if command -v bun >/dev/null; then js=(bun --config=/dev/null --no-env-file); else js=(node); fi
  plugin=$(codex plugin add pro@pro-skills --json | "${js[@]}" -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).installedPath')
  [[ "$plugin" = /* && -f "$plugin/scripts/run.sh" ]] || { echo "Cannot locate installed reviewers"; exit 1; }
  sh "$plugin/scripts/run.sh" codex-link
)
```

Only native agents need the last command. It links the reviewers into `~/.codex/agents/pro` (or `$CODEX_HOME/agents/pro`).
Open `/hooks` and review the guard. Codex skips it until you trust it and asks again when it changes.
Plugin hooks need Codex 0.175 or later.

Start a new session to load the plugin.

### GitHub Copilot CLI

```bash
copilot plugin marketplace add paulrdrs/pro-skills
copilot plugin install pro@pro-skills
```

Start a new session. The guard only runs in folders you trust. Check `/subagents` for `reviewer-*`.

## Skills

Your agent can pick up these five skills from the task. You don’t need to name them.

| Skill | Try it |
| --- | --- |
| [review-loop](skills/review-loop) | “Push these changes to my PR.” |
| [why](skills/why) | “Why do we wait 45 seconds before retrying? Do we still need to?” |
| [technical-writing](skills/technical-writing) | “Show me how to use the CSV export in one README example.” |
| [agent-writing](skills/agent-writing) | “Make the test instructions in AGENTS.md easier to follow.” |
| [unslop](skills/unslop) | “Shorten these release notes. Keep the migration steps.” |

Start these seven by name, for example `/pro:recall` or `$pro:recall`.

| Skill | What it does |
| --- | --- |
| [peer-review](skills/peer-review) | Review someone else’s PR and draft comments for approval. |
| [recall](skills/recall) | Pick up where you left off in this workspace. |
| [sharpen](skills/sharpen) | Get a prompt you can edit before the work starts. |
| [reflect](skills/reflect) | Get perspectives you missed in the conversation. |
| [distill](skills/distill) | Turn repeated corrections into a proposed skill edit and a regression case. |
| [figure-it-out](skills/figure-it-out) | Get a plan for a tricky task, then approve it and see what worked. |
| [setup](skills/setup) | Choose reviewer permissions, models, effort and how to commit review fixes. |

## Review settings

**Models.** Run `/pro:setup` or `$pro:setup` to change the [defaults](models.json). Your choices survive
updates in `~/.config/pro-skills/models.json`, or `$XDG_CONFIG_HOME/pro-skills/models.json` if set.
Each reviewer starts a separate session in your current client's CLI. You can mix CLIs with `setup`.
Each one needs its own sign-in and uses that account's allowance. Resumes keep the same settings.
Ask `setup` for Copilot Fusion if you want Copilot to choose the model on each turn. Fusion manages effort itself.

**Reviewer permissions are off by default.** Ask `setup` to enable, inspect, repair or remove automatic
approval in each client. Reviewers can send code to a model, use account credits and run targeted tests.
Only enable this for work you trust. Your choice applies across projects.

The plugin checks reviewer lookups, starts and resumes through Claude Code and Copilot’s `PreToolUse`
hooks and Codex’s `PermissionRequest` hook. In Codex, review the hook in `/hooks` before trusting it.
It can approve running the launcher outside the parent sandbox. If an update moves the plugin,
ask [setup](skills/setup/SKILL.md#reviewer-permissions) to repair the saved path. Other commands
keep their usual permission checks. Starts and resumes need Git in `/usr/bin` or `/bin` to confirm
the checkout root.

Use resolved paths (`pwd -P`) for the checkout, brief and proof directory. Create proof directories
under `umask 077`. Symlinks, hard-linked briefs, group- or world-writable directories without the
sticky bit and macOS directory ACL grants fall back to ordinary approval. Keep shared directory permissions intact.

**Fixes.** When preparing or updating your PR, the agent sends each round’s fixes back for review together.
Round one covers issues and nits. Round two accepts new nits only if the first round’s fixes introduced them.
After that, reviewers verify earlier fixes and flag issues only. The loop stops after five rounds, including
any final pass. A standalone review leaves the branch alone unless you ask for fixes.

By default, the review loop folds fixes into earlier commits only on unpublished branches.
Use `/pro:setup` or `$pro:setup` to keep fixes separate or to allow rewriting your published branch.
All three clients read the global Git setting [`pro.reviewFixups`](skills/setup/SKILL.md#git-preference).

**Permissions.** Opening a PR or updating it with changes includes the push it needs. Preparing a PR
locally doesn't publish it. Peer review uses your GitHub connection and posts only with your approval.
Running someone else’s PR code requires isolation or your explicit approval.

The [launcher](skills/review-loop/reviewer.ts) starts outside the checkout and restricts connected tools.
Claude and Codex can run targeted tests with a fresh proof directory each round. Copilot gets file search
and reads only. A failed launch stops the review. You can explicitly request native agents, which may
inherit connected tools. Copilot's `/subagents` and Codex's agent links apply only to native reviews.

We've tested the launcher on macOS. It uses CLI permissions and still allows local reads. Session state
and logs can contain private code. They stay under `$XDG_CACHE_HOME/pro-skills/reviewers` (default
`~/.cache/pro-skills/reviewers`) until you remove them. Each CLI may also keep its own history.
For untrusted code, use a disposable environment without credentials or connected services.
Even a test can write files or use the network.

## Update

Run the commands for your client, then start a new session.

### Update Claude Code

```bash
claude plugin marketplace update pro-skills
claude plugin update pro@pro-skills
```

### Update ChatGPT/Codex

```bash
(
  set -eo pipefail
  codex plugin marketplace upgrade pro-skills
  if command -v bun >/dev/null; then js=(bun --config=/dev/null --no-env-file); else js=(node); fi
  plugin=$(codex plugin add pro@pro-skills --json | "${js[@]}" -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).installedPath')
  [[ "$plugin" = /* && -f "$plugin/scripts/run.sh" ]] || { echo "Cannot locate installed reviewers"; exit 1; }
  sh "$plugin/scripts/run.sh" codex-link
)
```

### Update GitHub Copilot CLI

```bash
copilot plugin marketplace update pro-skills
copilot plugin update pro@pro-skills
```

## Contributing

If a skill missed something on your project, a small example I can run is a good place to start.
I also want to know when a new model gets the same result without the skill. That’s a chance to cut
an instruction.

[How I decide what stays](PHILOSOPHY.md) · [How to contribute](CONTRIBUTING.md)

## License and credits

[MIT](LICENSE)

Thanks to [Lauren Tan](https://github.com/poteto) for [pstack](https://github.com/cursor/plugins/tree/main/pstack)
([MIT](https://github.com/cursor/plugins/blob/main/pstack/LICENSE)). `sharpen` and `figure-it-out` grew out
of her skills of the same names. The check beyond the diff in `reviewer-logic` comes from her `blast-radius`.
Her work also inspired `technical-writing`, `unslop`, `recall`, `reflect` and `why`.

Thanks to [Matt Pocock](https://github.com/mattpocock) for
[writing-for-agents](https://github.com/mattpocock/skills/tree/main/skills/productivity/writing-for-agents)
([MIT](https://github.com/mattpocock/skills/blob/main/LICENSE)), the starting point for `agent-writing`.
