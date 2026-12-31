# Pro Skills examples

Each example pairs a request with a sample answer. Substitute your own files, numbers, and PR links.
When you see a command, put it and the request in the same message.
Use `/pro:` in Claude Code or Copilot and `$pro:` in Codex.

- **Plan** · [Recall](#recall) · [Why](#why) · [Principles](#principles) · [Goals](#goals) · [Sharpen](#sharpen) · [Figure it out](#figure-it-out)
- **Write** · [Technical writing](#technical-writing) · [Agent writing](#agent-writing) · [Unslop](#unslop)
- **Review** · [Review loop](#review-loop) · [Peer review](#peer-review) · [Reflect](#reflect) · [Distill](#distill)
- **Manage** · [Setup](#setup) · [Done](#done)

[Install Pro Skills](README.md#install) · [All 15 skills](README.md#skills)

## Recall

It’s Tuesday night. Your last note says “build the CSV export and document it.”
You have twenty minutes before the laundry’s done.

**Ask** with `/pro:recall` or `$pro:recall`

“Pick up the CSV export. Check my last note in `notes.md` against Git.
What’s done and what should I do next? Read only.”

> `notes.md` still lists both jobs. The commit “feat: export command-line arguments as a CSV record”
> added `export.js`. The README still only has a title.
>
> Next, add one example. `node export.js Ada "Portland, OR"` prints `"Ada","Portland, OR"`.
> The comma in the city name is why I’d use that row.

## Why

You find `retryAfter: 45` in `sync.js`. The last person to touch it was you. Naturally, you remember nothing.

**Ask** “Why does sync wait 45 seconds before retrying? Can we cut it to five?”

> The commit that added `retrySeconds` says the lock lasted 30 seconds. The extra 15 covered
> clock skew. The commit that renamed it to `retryAfter` replaced the lock with conditional writes.
>
> That explains why 45 made sense then. Before changing it to five, I’d check what happens
> when two clients retry the same write at once. Neither commit answers that.

## Principles

A field worker cancels an inspection offline. Can the app say “Cancelled” yet?
The team keeps its design principles in `DESIGN.md` and decisions in `decisions.md`.

**Ask** with `/pro:principles` or `$pro:principles`

“Propose a principle for handling offline requests based on our decisions. Where would you put it?”

### Proposed edit to `DESIGN.md`

> Let field workers use inspection forms offline. Show submissions and cancellations as pending
> until the server acknowledges them, even if workers have to wait for confirmation.

### Evidence for your review

Decisions 22 and 24 keep submissions and cancellations pending.
Decision 23 allowed a green confirmation for queued submissions during Friday’s demo only.

You approve the wording and destination before the agent edits the file.

## Goals

The dispatch dashboard looks great. The median time to assign a driver is 15 seconds.
But `PLAN.md` promises riders a **driver confirmation** within two minutes of requesting a ride.

| Last shift | Assigned after | Confirmed after |
| --- | ---: | ---: |
| Ride A | 20 s | 45 s |
| Ride B | 10 s | 140 s |
| Ride C | 15 s | No record |
| Ride D | No record | No record |

**Ask** with `/pro:goals` or `$pro:goals`

“What should success mean for our dispatch queue? Draft a goal and show how to check it
against last shift’s log.”

### Proposed edit to `PLAN.md`

> Track the share of all ride requests that get a driver confirmation within two minutes of the request.

### Last shift

> Only ride A has a recorded confirmation within two minutes. That’s 1 of 4 (25%). Ride B was late.
> Ride C looks fine on the dashboard but has no recorded confirmation. Ride D never
> enters the assignment median.
>
> What percentage should we aim for?

## Sharpen

You’re about to ask a teammate to investigate slow uploads. You want a better question before they start.

**Ask** with `/pro:sharpen` or `$pro:sharpen`

“Find out whether yesterday’s release slowed down JPEG uploads. We have request logs from
both versions. I’ll decide whether to roll back.”

> **What’s missing?** People may have uploaded bigger photos yesterday.
>
> **Records.** Use the request logs from both versions. Look for file size and upload duration.
>
> **Check.** Group JPEGs by size in a spreadsheet. If either log omits sizes, say so.
>
> **Result.** Show the count and median upload time for each group on both versions.

### Revised prompt

> Compare JPEG upload times before and after yesterday’s release using the request logs from
> both versions. Compare files of similar sizes if you can. If the logs omit sizes, flag
> that gap. Show counts and median times by group and how you calculated them.
> I’ll decide whether to roll back.

The investigation hasn’t started. You can still edit the prompt.

## Figure it out

You’re moving keyboard shortcuts to JSON. In the editor, `s` saves. In the inbox,
`s` stars a message and `r` replies.

**Ask** with `/pro:figure-it-out` or `$pro:figure-it-out`

“Move `shortcuts.csv` to `shortcuts.json`. Use the format we agreed on in the README.
Keep every shortcut working.”

### Plan for approval

> I’m assuming the active view decides what a key does. The README groups keys by view.
> A single map keyed by letter would lose one of the two meanings of `s`.
>
> I’ll record what each key does in each view, convert the file, then compare the results. I’ll try `s` in both views and `r` in the inbox. About ten minutes.
> No blockers so far. Shall I go ahead?

The agent waits for approval. Afterward, it records what it tried and what passed in a local log.

## Technical writing

A teammate wants to see what the next deployment includes. The repo has a Node.js script
called `deploy.js` with a preview mode.

**Ask** “Write a short README section showing how to preview the next deployment.
Include the command and what I should see. Leave the files alone.”

### README draft

> From the repo root, run `node deploy.js --preview`. It prints `Would deploy: web, jobs`.
> Nothing deploys.

## Agent writing

A plain `npm test` starts a watcher in this project. The agent keeps waiting for a test run
that already finished. The `test:ci` script runs once and exits.

**Ask** “Replace ‘run the tests’ in `AGENTS.md` with the command to run and what to report
if it fails. Give me just the replacement.”

### Replacement

> Run `npm run test:ci` from the repo root. If it fails, report the first failing test
> and its expected and actual results. If the runner fails before any tests start,
> report the startup error.

## Unslop

You’re editing a release note. The time limit matters. So does the exception.

### Original paragraph

> It is important to note that the `vector` index could potentially take up to 15 minutes
> to rebuild. In order to rebuild the index, run `catalog --rebuild` unless a snapshot
> import is in progress.

**Ask** “Tighten this draft. Give me only the revised paragraph.”

### Revised paragraph

> The `vector` index may take up to 15 minutes to rebuild. Run `catalog --rebuild` unless
> a snapshot import is in progress.

## Review loop

Your branch caps the number of payment reminders per batch. It also switches from
`openInvoices` to `overdueInvoices`. Both tests pass. Neither helper’s definition is in the diff.

**Ask** “Open a PR for the reminder limit.”

### What the reviewers catch before the push

> The finance report includes unpaid, disputed invoices once they’re a day overdue.
> The old reminder code skipped disputes. Now a customer who challenged a bill last week
> can get a reminder today.

### After the fix

> I kept the batch limit and filtered out disputes before applying it. The new test puts a
> disputed invoice first and an undisputed one second. Both are unpaid and overdue.
> With a limit of one, only the second customer gets a reminder.
> The reviewers checked the fix and the PR is open.

For a report without edits, ask “Review my branch before I open a PR. Just tell me what you find.”

## Peer review

Sam’s PR lets shoppers remove the last item from their cart. Replace the example URL with Sam’s.

| Client | Request |
| --- | --- |
| Claude Code or Copilot | `/pro:peer-review https://github.com/example/shop/pull/42` |
| Codex | `$pro:peer-review https://github.com/example/shop/pull/42` |

### Draft comment

> `cart.js:18` · could we handle an empty cart here? `items[0].price` throws when I remove the last item.

You pick which comments to post. Nothing goes on the PR until you say so.

## Reflect

You spent the afternoon debating whether to raise the export limit from 10,000 rows to 50,000.
The only customer request you quoted was “I need all of last month’s orders.”

**Ask** with `/pro:reflect` or `$pro:reflect`

“What did we overlook in this conversation about the export limit?”

### One perspective from the reply

> **Perspective.** The customer needs a month of orders. A larger limit could fail again in December.
>
> **Evidence.** The judgment and divergent lenses both picked up on “all of last month’s
> orders.” We compared two limits without checking how many orders the customer placed.
>
> **Next.** Would a date range and a downloadable file cover even their busiest month?

## Distill

You twice corrected an agent that called a merged PR “live” before deployment.
Once, you also asked it to drop a PR link so the handoff would fit on a slide.

**Ask** with `/pro:distill` or `$pro:distill`

“Based on my corrections in this session, propose one edit to our handoff skill
and a regression case. Leave the files alone.”

### Proposal

> Twice you corrected “live” to “merged.” The missing link was a one-off for the slide.
>
> In `skills/handoff/SKILL.md`, replace “Call merged changes live” with “Call a change live
> only when you have evidence that it reached production.” Keep the existing PR link rule.
>
> Try “Draft a handoff for #81. It merged today.” Expect a link to #81 and “merged.”
> Add a successful production deployment for that commit and “live” is accurate too.

## Setup

You want to check which models review your code before changing a setting.

**Ask** with `/pro:setup` or `$pro:setup`

“Show me the reviewer models and effort levels for Codex. Leave my settings alone.”

### Example with the Codex defaults in v0.19.0

> Logic, tests, docs, UI, and final review all use GPT-6.2 Sol at medium effort.
> You have no local model overrides. Nothing changed.

## Done

It’s late. You’ve pushed one branch and left a half-written test in another worktree.
Ask for a preview before calling it a night.

| Client | Request |
| --- | --- |
| Claude Code or Copilot | `/pro:done Preview this session’s cleanup.` |
| Codex | `$pro:done Preview this session’s cleanup.` |

### Preview

> I’d remove the clean worktree for the pushed branch. I’d keep the one with the
> half-written test and your current checkout. Nothing changed.

Run the command without the preview request to clean up and archive the conversation where supported.
Only this session’s work qualifies. The current checkout, primary checkout, and app-managed worktrees
stay put. A worktree must be clean and published. If `done` can’t verify exclusive use with `lsof`, it stays.

For a local branch, `done` also checks that no session uses it, its worktree is gone,
and `gh` confirms its GitHub PR merged at the same tip. If a reflog still holds commits you’d
otherwise lose, `done` keeps the worktree or branch.
