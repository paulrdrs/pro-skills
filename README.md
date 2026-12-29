# Pro Skills

Pro as in Project, not as in Professional.

![A programmer works by lamplight in a small apartment above the sleeping city.](assets/banner.png)

These are the skills I use on my side projects, updated for the latest frontier models.

I want a second pair of eyes on a two-line change, especially if I wrote it at 1 a.m. When I come back
a month later and ask why I made that change, I want to know what I wrote down and what the model inferred.

Whenever I try a new model, I look for [instructions I can delete](PHILOSOPHY.md).

[claude.ai](#claudeai) · [Claude Code](#claude-code) · [ChatGPT/Codex](#chatgptcodex) ·
[GitHub Copilot CLI](#github-copilot-cli) · [All 16 skills](#skills)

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

## Five rounds or three? Let’s [`probe`](skills/probe)

“Would shorter reviews save us money?”

In [this example](evals/probe/rounds), three rounds cost 18 credits. The full reviews cost 27.
But the shorter run pauses right before the final reviewer catches a duplicate charge.

Use [`principles`](skills/principles) to spell out which trade-offs you’ll accept and
[`goals`](skills/goals) to say how you’ll measure success. `probe` can use what you’ve already
written. You don’t need to run all three.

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

## Calling it a night? [`done`](skills/done)

Run `/pro:done` in Claude Code or Copilot, or `$pro:done` in Codex. It only cleans up what this
session created. It uses `lsof` to check for open files before removing a clean, published
worktree. If it can’t verify exclusive use, the worktree stays. It deletes local branches
once `gh` confirms their GitHub PRs merged.
It archives the conversation where supported. Ask for a preview to see what would go.

Say we created two worktrees tonight. One’s pushed. The other has a half-written test.
Only the first goes. Your current worktree and any the app manages stay put.
After an amend or rebase, `done` also keeps a worktree or branch if its reflog still
holds commits you’d otherwise lose.

## Install

For local sessions, install Git and either [Node.js](https://nodejs.org/) (22.18+ on 22.x, or 24.3 and up)
or [Bun](https://bun.sh/docs/installation). The guard and helpers need one of those runtimes.

### claude.ai

1. Open [Plugins](https://claude.ai/plugins) and choose **Add → Add marketplace → Add from a repository**.
2. Enter `paulrdrs/pro-skills`, leave **Sync automatically** on for updates, and click **Sync**.
3. Open **Pro Skills** from the `pro-skills` marketplace and click **Add**. In local sessions,
   the plugin can run code without asking. Click **Continue** if you trust it.

Once the listing shows **From pro-skills** and **Added**, you’re all set. If you previously uploaded
a ZIP, open the copy marked **By you** and choose **… → Disable**.

### Command line

With your CLI installed, run its two commands in Bash or Zsh on macOS or Linux. Start a new session.
The defaults are ready to use. [Setup](#setup) is optional.

#### Claude Code

```bash
claude plugin marketplace add paulrdrs/pro-skills &&
  claude plugin install pro@pro-skills --scope user
```

Check `/skills` for `pro:` skills and `/agents` for `pro:reviewer-*`.

<details>
<summary>Optional Claude Code settings</summary>

To run Git commands such as `rebase --continue` without opening an editor, set `GIT_EDITOR` and
`GIT_SEQUENCE_EDITOR` to the string `"true"` under `env` in `~/.claude/settings.json`. Otherwise the guard
asks the agent to set them per command.

To import individual [rules](rules) into every Claude Code session, clone the repo and add one line per rule
to `~/.claude/CLAUDE.md`, for example `@/path/to/pro-skills/rules/git.md`.

</details>

#### ChatGPT/Codex

```bash
codex plugin marketplace add paulrdrs/pro-skills &&
  codex plugin add pro@pro-skills
```

Open `/hooks` in Codex 0.175 or later and review the guard. Codex skips it until you trust it
and asks again when it changes.

<details>
<summary>Optional native Codex reviewers</summary>

The default reviewer launcher needs no extra steps. If you prefer native agents, run
`$pro:setup link my native reviewers` and start a new session. This links reviewers into
`$CODEX_HOME/agents/pro` (usually `~/.codex/agents/pro`). Native agents can inherit connected tools.

</details>

#### GitHub Copilot CLI

```bash
copilot plugin marketplace add paulrdrs/pro-skills &&
  copilot plugin install pro@pro-skills
```

The guard only runs in folders you trust. Check `/subagents` for `reviewer-*`.

### Setup

Run `/pro:setup` in Claude Code or Copilot, or `$pro:setup` in Codex. Pick a setting or ask directly.

- “Turn on [automatic updates](#update).”
- “Show me [who reviews my code](#my-reviewers-my-rules).”

You can change your mind later. Run setup again to change a setting or turn it off.

## Skills

Your agent can pick up these six skills from the task. You don’t need to name them.

| Skill | Try it |
| --- | --- |
| [review-loop](skills/review-loop) | “Push these changes to my PR.” |
| [probe](skills/probe) | “Should we cut reviews from five rounds to three? What would we miss?” |
| [why](skills/why) | “Why do we wait 45 seconds before retrying? Do we still need to?” |
| [technical-writing](skills/technical-writing) | “Show me how to use the CSV export in one README example.” |
| [agent-writing](skills/agent-writing) | “Make the test instructions in AGENTS.md easier to follow.” |
| [unslop](skills/unslop) | “Shorten these release notes. Keep the migration steps.” |

Start these ten by name, for example `/pro:recall` or `$pro:recall`.

| Skill | What it does |
| --- | --- |
| [principles](skills/principles) | Decide which trade-offs to make again and where to draw the line. |
| [goals](skills/goals) | Define what success looks like and how to check it. |
| [peer-review](skills/peer-review) | Review someone else’s PR and draft comments for approval. |
| [recall](skills/recall) | Pick up where you left off in this workspace. |
| [done](skills/done) | Clean up this session’s worktrees and merged local branches, then sign off. |
| [sharpen](skills/sharpen) | Get a prompt you can edit before the work starts. |
| [reflect](skills/reflect) | Get perspectives you missed in the conversation. |
| [distill](skills/distill) | Turn repeated corrections into a proposed skill edit and a regression case. |
| [figure-it-out](skills/figure-it-out) | Get a plan for a tricky task, then approve it and see what worked. |
| [setup](skills/setup) | Set up automatic updates and review preferences. |

<a id="review-settings"></a>

## My reviewers, my rules

I like a second opinion. After five rounds, I’d like some sleep.

Open [setup](#setup) to change how reviews work.

- **Pick your reviewers.** Mix models, effort levels, and CLIs. Your choices survive updates.
- **Decide where fixes land.** Fold them into earlier commits or keep them separate. Published history
  stays untouched by default.
- **Skip repeat prompts.** Automatic approval is off by default. Opting in covers every project in that client.
  Reviewers can send code to models, use credits, and run tests.

**Running untrusted code?** Use a disposable environment without credentials, connected services,
or access to your checkout.

[How reviews work](REVIEWS.md) · [Default models](models.json) · [Setup](skills/setup)

## Update

On [claude.ai](#claudeai), **Sync automatically** keeps Pro Skills up to date from GitHub.

For CLI installs, turn on automatic updates in [setup](#setup).

- Claude Code waits up to ten minutes after your first message in an interactive session before
  checking for updates. Keep the session open until the check finishes.
- Copilot checks at session start in trusted folders.
- Codex uses a daily user task on macOS (launchd) or Linux (systemd). Rerun setup
  to refresh the updater itself. Turn the task off before uninstalling.

Only opt in if you trust future releases to run code on your machine. Start a new session to pick up
changes. Use setup to repair stale reviewer permissions. In Codex, review changed hooks in `/hooks`.

Prefer manual updates? Run the commands below for your client.

### Update Claude Code

```bash
claude plugin marketplace update pro-skills &&
  claude plugin update pro@pro-skills
```

### Update ChatGPT/Codex

```bash
codex plugin marketplace upgrade pro-skills &&
  codex plugin add pro@pro-skills
```

If you use [native reviewers](#chatgptcodex), relink them in a fresh session with
`$pro:setup link my native reviewers`. Restart Codex to load the new links.

### Update GitHub Copilot CLI

```bash
copilot plugin marketplace update pro-skills &&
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
Her [post on project decisions](https://x.com/poteto/status/2137630422595231887) inspired `principles`, `goals` and `probe`.

Thanks to [Matt Pocock](https://github.com/mattpocock) for
[writing-for-agents](https://github.com/mattpocock/skills/tree/main/skills/productivity/writing-for-agents)
([MIT](https://github.com/mattpocock/skills/blob/main/LICENSE)), the starting point for `agent-writing`.
