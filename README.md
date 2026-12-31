# Pro Skills

Pro as in Project, not as in Professional.

![A programmer works by lamplight in a small apartment above the sleeping city.](assets/banner.png)

These are the skills I use on my side projects, updated for the latest frontier models.

I want a second pair of eyes on a two-line change, especially if I wrote it at 1 a.m. When I come back
a month later and ask why I made that change, I want to know what I wrote down and what the model inferred.

Whenever I try a new model, I look for [instructions I can delete](PHILOSOPHY.md).

[claude.ai](#claudeai) · [Claude Code](#claude-code) · [ChatGPT/Codex](#chatgptcodex) ·
[GitHub Copilot CLI](#github-copilot-cli) · [All 15 skills](#skills) · [Examples](EXAMPLES.md)

## Where was I? Better [`recall`](EXAMPLES.md#recall)

You open your laptop after dinner. Your last note says “build the CSV export and document it.”
You’re pretty sure you did half of that.

Run `/pro:recall` in Claude Code or Copilot, or `$pro:recall` in Codex.
Ask “Where did we get to with the CSV export?”

> You committed `export.js`. The note is stale. The README still only has a title.\
> Next, add one example command and the row it prints.

## 45 seconds? I wonder [`why`](EXAMPLES.md#why)

“Why does sync wait 45 seconds before retrying? Can we cut it to five?”

> We waited 30 seconds for the lock to expire and added 15 for clock skew.
> Conditional writes replaced the lock. The delay stayed. Git history alone can’t
> tell us whether five seconds is safe.

## One last [`review-loop`](EXAMPLES.md#review-loop) before I push

You add a batch limit to payment reminders. Both tests pass. You tell the agent, “Open a PR.”

Before the agent pushes, the reviewers check who gets an email.

> You reused the finance report’s overdue list. An invoice can be both overdue and disputed.
> Now you’re asking customers to pay bills they’ve already challenged.

The agent fixes the filter, adds a regression test, and gets the fix reviewed before opening the PR.

[Review someone else’s PR](EXAMPLES.md#peer-review) · [More prompts and sample answers](EXAMPLES.md)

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

Click a skill for a prompt and sample answer. Your agent can pick up these five from the task.

| Skill | Try it |
| --- | --- |
| [review-loop](EXAMPLES.md#review-loop) | “Push these changes to my PR.” |
| [why](EXAMPLES.md#why) | “Why do we wait 45 seconds before retrying? Do we still need to?” |
| [technical-writing](EXAMPLES.md#technical-writing) | “Show me how to preview a deployment in one README example.” |
| [agent-writing](EXAMPLES.md#agent-writing) | “Make the test instructions in AGENTS.md easier to follow.” |
| [unslop](EXAMPLES.md#unslop) | “Tighten this draft. Give me only the revised paragraph.” |

Start the other ten by name. Put the request after the command, as in
`/pro:done Preview this session’s cleanup.` (Claude Code or Copilot) or
`$pro:done Preview this session’s cleanup.` (Codex).

| Skill | What it does | Request after the command |
| --- | --- | --- |
| [principles](EXAMPLES.md#principles) | Identify trade-offs worth repeating. | What rule should we follow when a field worker goes offline? |
| [goals](EXAMPLES.md#goals) | Define success and a way to check it. | How can we tell if riders get a driver in time? |
| [peer-review](EXAMPLES.md#peer-review) | Draft comments for your approval. | `https://github.com/example/shop/pull/42` (replace with the PR link) |
| [recall](EXAMPLES.md#recall) | Pick up where you left off. | What’s left to do on the CSV export? |
| [done](EXAMPLES.md#done) | Clean up this session’s worktrees and merged local branches, then sign off. | Preview this session’s cleanup. |
| [sharpen](EXAMPLES.md#sharpen) | Improve a prompt before anyone acts on it. | Find out if yesterday’s release slowed JPEG uploads. |
| [reflect](EXAMPLES.md#reflect) | Find angles you missed. | What have we overlooked in this conversation? |
| [distill](EXAMPLES.md#distill) | Turn repeated feedback into a proposed skill edit and a regression case. | Suggest a change to the handoff skill based on my corrections. |
| [figure-it-out](EXAMPLES.md#figure-it-out) | Plan a task, wait for approval, then do it and record what worked. | Move `shortcuts.csv` to `shortcuts.json`. Keep every shortcut working. |
| [setup](EXAMPLES.md#setup) | Set update and review preferences. | Show me who reviews my code. |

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

[How reviews work](REVIEWS.md) · [Default models](models.json) · [Setup](#setup)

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
Her [post on project decisions](https://x.com/poteto/status/2137630422595231887) inspired `principles` and `goals`.

Thanks to [Matt Pocock](https://github.com/mattpocock) for
[writing-for-agents](https://github.com/mattpocock/skills/tree/main/skills/productivity/writing-for-agents)
([MIT](https://github.com/mattpocock/skills/blob/main/LICENSE)), the starting point for `agent-writing`.
