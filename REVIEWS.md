# How reviews work

“Review my branch” and “Open a PR” give the agent different jobs.

| What you ask for | What happens |
| --- | --- |
| Review my branch | The agent reports findings and leaves the branch alone unless you ask for fixes. |
| Prepare a PR locally | The agent fixes confirmed findings and gets the fixes reviewed. Nothing gets pushed. |
| Open a PR or update it with changes | The agent runs the same loop and pushes the reviewed changes as part of your request. |
| Review someone else’s PR | Run [peer-review](skills/peer-review) with the PR URL. It uses your GitHub connection and posts only the comments you approve. |

## Who reviews my change?

[Review prep](skills/review-loop/SKILL.md#review-prep) comes first. The agent reads the whole diff
against your request and fixes confirmed problems within scope if you’ve allowed edits.
All five rounds are still available for independent review.

The agent picks reviewers based on [what changed](skills/review-loop/references/reviewers.md#how-many).
A README change that describes code can get a single logic reviewer. For a sign-in change,
`review-loop` starts with a logic reviewer and two specialists. A fresh reviewer reads the whole
change at the end. On someone else’s PR, `peer-review` runs all four together in one round.

By default, each reviewer starts a separate session in your current client’s CLI. To change the
[defaults](models.json), run `/pro:setup` in Claude Code or Copilot, or `$pro:setup` in Codex.

> Use Codex for logic and the final pass. Use Claude Code for tests, docs, and UI. Set effort to medium.

Each CLI needs its own sign-in and uses that account’s allowance. A reviewer you assign to a CLI
uses it across all three clients.
New reviewers use your changes immediately. Resumed reviewers keep their original settings.
If you choose Copilot Fusion, Copilot manages effort and can pick a different model on each turn.

[Setup](skills/setup/SKILL.md#reviewer-models) saves model choices in `~/.config/pro-skills/models.json`
or `$XDG_CONFIG_HOME/pro-skills/models.json` if set.

## When does the loop stop?

For a standalone review, [review-loop](skills/review-loop) reports findings after one round and
any required final pass. It leaves the fixes to you unless you ask for them.

When preparing or updating your PR, the agent checks each finding against the code and sends
each round’s fixes back together. Even a docs-only fix gets another read.

- **Round one** covers issues and nits.
- **Round two** accepts new nits only if the first fixes introduced them.
- **Later rounds** verify earlier fixes and flag issues only.

The loop ends when the agent has resolved every confirmed finding, reviewers have checked the
latest fixes, and any required final pass is complete. **Five rounds is the limit**, including that pass.
If work remains, the agent stops before publishing and asks how to proceed.

## Where do fixes land?

Ask `setup` to change [`pro.reviewFixups`](skills/setup/SKILL.md#git-preference).
All three clients read this global Git setting across projects.

| Setting | What the agent can do |
| --- | --- |
| `unpushed` (default) | Fold fixes into earlier commits on an unpublished branch. |
| `never` | Give fixes their own commits. |
| `always` | Also fold fixes into published commits it can verify you created locally. Updating the branch can require a force push with an explicit lease. |

If ownership is uncertain, fixes stay separate. This preference alone never authorizes a push.

When folding fixes, the agent can resolve a conflict if the original commits make the answer clear.
It checks that each change still belongs to the right commit and that the final tree matches the
reviewed tree exactly. If it has to guess or finds unrelated edits, it stops and asks before pushing.

## What can reviewers access?

The [launcher](skills/review-loop/reviewer.ts) starts outside the checkout and restricts connected
tools. It relies on CLI permissions and still allows local reads. We’ve tested it on macOS.

- Claude Code and Codex can run [targeted tests](skills/review-loop/references/reviewers.md#runs-are-targeted).
  Each gets a fresh directory for scratch tests, caches and logs (the proof directory) in every
  round that allows tests. Reviewers report blocked checks and tests that didn't run.
- Copilot reviewers can search and read files only.
- The agent can correct a malformed request once if the launcher rejected it before starting
  the reviewer. Other launch failures stop the review. You can explicitly request native agents,
  which may inherit connected tools. Copilot’s `/subagents` and Codex’s agent links apply only to native reviews.

**Treat unfamiliar code as untrusted.** Even a test can write files or use the network.
[Peer-review](skills/peer-review) starts with a static read. Running someone else’s code requires
a disposable environment without credentials or access to the host checkout, or your explicit
approval for those commands on that revision. Keep connected services out of the disposable environment.

Session state and logs can contain private code. They stay in `~/.cache/pro-skills/reviewers`
or `$XDG_CACHE_HOME/pro-skills/reviewers` until you remove them. Each CLI may keep its own history.

## Can I skip repeated permission prompts?

Automatic approval is **off by default**. Ask [setup](skills/setup/SKILL.md#reviewer-permissions)
to enable, inspect, repair, or disable it separately in each client. The choice applies across projects.
Only enable it for work you trust. Reviews can send code to a model, use account credits, and run tests.

Claude Code and Copilot use `PreToolUse`. In Codex, review the `PermissionRequest` hook in `/hooks`
before trusting it. It can approve running the launcher outside the parent sandbox.
The hooks check reviewer lookups, starts, and resumes. Other commands keep their usual permission checks.

### Why am I still getting prompts?

1. **Check the installation.** Ask `setup` for the status in this client. If an update moved the
   plugin, ask it to repair the saved path. An enabled setting alone can’t tell you if the client trusts the hook.
2. **Check the checkout.** Starts and resumes need Git in `/usr/bin` or `/bin` to verify the worktree root.
   Run from that root. Use resolved paths (`pwd -P`) without spaces or shell operators.
3. **Check the brief.** Use a private folder under the system temporary directory or Claude Code’s
   scratchpad, outside the checkout. Create a fresh `.md` or `.txt` file with mode `0600` for each read.
4. **Check the directories.** Create proof directories under `umask 077`. Symlinks, hard-linked briefs,
   group- or world-writable directories without the sticky bit, and macOS directory ACL grants fall back
   to ordinary approval. Leave shared permissions intact.

[Back to Pro Skills](README.md)
