---
name: review-loop
description: "Run automatically before opening a PR, marking it ready, or pushing new changes to an existing PR of mine. Use for 'open a PR', 'push the fix to my PR', 'update the PR with these changes' and requests to review or look over my own branch, including 'the usual review' and 'review with subagents'. No separate review request needed. Skip title or description edits alone and PRs opened by someone else."
---

# Review loop

Reviewers read the change from their areas and answer with findings or "No findings". A round covers the
responses from every reviewer assigned to that revision. I challenge each finding and report the ones that hold up.

The reviewers' independent read is what I'm asking for. Launch them however small or obvious the change looks: your
own read adds to theirs and never replaces it. Follow the [launch instructions](references/reviewers.md#launching)
to correct a rejected request. If you still can't launch a reviewer, stop and tell me.

## Scope

- **Preparing or updating my PR** defaults to fix mode. Challenge findings, fix confirmed issues and nits
  within scope, commit the fixes and have reviewers check them again. This includes opening a PR, marking it
  ready and pushing changes to its branch. Don't wait for a separate request to fix or re-review.
- **A standalone review** defaults to read-only. Review the committed range, flag uncommitted
  changes separately and report after one round and any required final pass. No edits or mutation checks.
- **“Review my branch and fix issues”** allows edits. Leave standalone fixes unstaged unless I explicitly
  ask you to commit them. This applies during prep and every round.
- **My explicit limits win.** Leave unrelated edits alone. If I ask for fixes without commits, leave them
  unstaged and review the isolated working diff. If I forbid fixes, report findings without changing the branch.
  During prep and every round, ask before rewording text I approved or changing agreed behaviour.
- **Publication is separate.** Preparing a PR locally doesn't authorize a push. Open, update, mark ready
  or push only as requested. Never publish unresolved findings as a clean review.

Keep these limits if following a repo-specific skill.

**If the repo has a review-loop skill of its own** (in `.claude/skills/`, `.agents/skills/` or what its `AGENTS.md`
names), follow that one instead, and stop here.

Use the bundled reviewer launcher by default for every read. Follow my explicit launch preferences.
The shared review core is in `references/`: `reviewers.md` (picking and running reviewers, targeted runs),
`brief-template.md`, `round-template.md` and `challenge.md`.

## Review prep

1. If authorized, commit the change on its own branch following the repo’s commit rules.
   If authorized to [rebase onto a new base](references/git.md#rebase-onto-a-new-base),
   resolve clear conflicts as you go. Test and review the new range even if the files look unchanged.
2. Run the targeted checks for what the change touches: the test files for the changed modules, and lint and format
   on the changed files (`references/reviewers.md`, "Runs are targeted"). Report failures. Fix and rerun only within the agreed scope. Check what CI covers.
3. Resolve the target before reusing a review. For an existing PR, check its current base repository
   and branch. For a new PR, use the requested target or the repository default. For standalone review,
   use the requested comparison or the default branch. Fetch the target and use
   `git merge-base HEAD <fetched target>` and `git rev-parse HEAD` as every reviewer's base and tip.
   If a local ref is missing, check the verified remote and fetch the named branch directly.
   If the target is still unclear or unavailable, stop and say why.
   Reuse clean results only for the same target, merge base and tip. Check that they cover every reviewer
   and pass required now. Run any missing reads, including a newly requested final pass. Review the full
   range again after a retarget or new work outside this loop. Don't restart the loop for its own push.
4. Before round one, read the whole diff yourself against my request. What did you miss? What changed
   that I didn't ask for? Check the cases the tests leave out. In fix mode, correct confirmed problems
   within scope and rerun affected checks. [Commit fixes](references/git.md#commit-fixes) when authorized
   and refresh the range. For any uncommitted fixes,
   leave them unstaged and include their isolated diff alongside the committed range when choosing
   reviewers and in every brief. Stop if you can't separate unrelated edits. In a read-only review,
   stick to the committed range and save findings for the report. Keep your conclusions out of the brief.
   Do this once per loop. Prep uses none of the five rounds. Even a clean prep needs independent review.
5. Pick the reviewers as `references/reviewers.md` says. For a change in the high-risk row, `reviewer-final` comes
   after the rounds (below), not in round 1.
6. Write the brief from `references/brief-template.md`, in the scratchpad (`references/reviewers.md`). Follow its proof
   directory instructions for each reviewer and round. State what the change is meant to do. Leave out why
   I think the code is right and how I designed it. A reviewer who reads my reasoning tends to agree with it.
   After the first read, explain declines so the reviewer can judge them. For a change people see, save
   screenshots of it in the scratchpad and list their paths.
7. Record `git rev-parse HEAD` and the top entry of `git reflog`, check `git status --porcelain --untracked-files=all`
   for a baseline, then launch the reviewers. Preserve any pre-existing edits and tell reviewers to read the tip via git.

## Each round

1. **Wait for every reviewer** asked to read this round before changing anything. Then check the commit, the status
   and the reflog again. Only untracked files in this round's allocated directories may be new.
   If anything else changed, stop, discard the answers and tell me which round and reviewers were involved.
2. **Challenge each finding** using [these checks](references/challenge.md). In follow-ups, check that
   the fixes work and look for regressions. Act on missed issues anywhere in the change, every round.
   In round one, accept nits across the change. In round two, accept new nits only if the round-one fixes
   introduced them. From round three, ignore new nits. A failed fix for an accepted nit still needs work.
   Record why you decline a finding.
   In fix mode, [verify missing or ineffective tests](references/challenge.md#verify-a-mutation). Decline
   a coverage gap only if the intended assertion catches the regression. Report inconclusive evidence.
3. **Clear the scratch.** Archive and remove only this round's scratch files. For review only, proceed to
   the final pass if needed, then report. In fix mode, a round is clean only when no accepted issue or nit
   remains and reviewers have checked the latest fixes. Only then proceed to the final pass or publication.
4. **Limit the loop to five rounds**, counting the first read, follow-ups and any required final pass.
   If an accepted finding or required read remains after round five, stop before publishing and ask me
   how to proceed. Report the remaining findings, their causes and what you tried. Never skip a required read
   or start round six on your own.
5. **Fix each accepted finding.** Check for [recurring causes](#when-findings-keep-coming-back) first.
   Add regression coverage where it helps. Run targeted checks until
   they pass. [Commit fixes](references/git.md#commit-fixes) against the commits that introduced them
   when my Git settings and the repo allow it. Keep fixes separate when folding is unsafe or disabled.
   If commits are off limits, skip the Git steps. Give reviewers the isolated diff instead of a new commit.
6. **Send one follow-up round for all the fixes**, even if only tests, docs or wording changed.
   Keep fixups for different commits separate. Continue the reviewers who raised the findings and those
   whose areas changed. Keep clean results for untouched areas and tell me who sits out.
   Use [the round template](references/round-template.md) with the diff since each reviewer's last read,
   all fixes and any declines with reasons. Record what each read.
   When tests are permitted, [allocate fresh proof directories](references/reviewers.md#allocate-proof-directories).
   Otherwise, or if allocation fails, mark that reviewer's round `read only`.
7. Repeat from step 1. Don't count a passing test run as a reviewer read.

## When findings keep coming back

Track the cause of each accepted finding across rounds. “Undo can't tell a person's edit from its own”
is a cause. “Another undo bug” is a label. Count distinct rounds, even when different reviewers spot it.

- **Second round with the same cause:** reconsider the design before patching again. Look for duplicated
  rules or missing information. After a restructure, tell all reviewers what changed and have them read
  the full range again.
- **Third round with that cause:** revisit the requirement before another fix. Compare the intended outcome
  with the failing cases and the constraints that survived the redesign. If the requirement still holds,
  explain why and address the cause. If it looks wrong, ambiguous or incompatible with another requirement,
  stop and show me the evidence, what you tried and the smallest change you recommend. Wait for my decision
  before changing the requirement or publishing. The five-round limit still applies.

Separately, stop and ask me if a reviewer raises the same declined finding a third time.

## Final pass

For high-risk changes or when I request it, use the same five-round budget. Reserve a round for
`reviewer-final`. Give it a neutral brief with the full range and, for uncommitted fixes, an isolated
snapshot of the agreed edits. Stop if you can't separate unrelated work. Check the working state throughout.

After its independent read, ask that same reviewer to check declined findings and their reasons. Both
responses count as one round. The final reviewer reports issues only. Apply the same challenge, scratch
cleanup and stopping rules. In review-only mode, report and stop. In fix mode, send any fixes back to the
same final reviewer and affected area reviewers together until all are clean. Never launch a second final reviewer.

## After the loop

1. Check for changes since the last read. Return any unreviewed changes to affected reviewers within the
   round limit. Recheck the target and range before publication. If the target or merge base changed,
   review the newly resolved range before proceeding.
2. [Fold fixups](references/git.md#fold-fixups) only after a clean review. Resolve straightforward
   replay conflicts yourself. Preserve each commit's intent and verify the exact reviewed tree
   before publishing. A verified history-only change needs no further round.
3. [Publish](references/git.md#publish) only as requested. In fix mode, stop if any confirmed finding remains.
   If the review depends on uncommitted fixes, list what the push would omit and stop. Before opening or
   marking a PR ready, verify its remote source branch points to the reviewed tip or its verified folded
   replacement. If it differs and a push isn't authorized, stop and ask. Never mark an older revision ready.
4. Check CI if available. Report failures and gaps. Review any authorized CI fixes before pushing again
   within the same round limit. Apply the same Git preferences.
5. Merge only when I say so.

## What to give me

- A table of rounds × reviewers: what each found, what was fixed, what was declined and why.
- The final head, the number of commits before and after, each commit the review added and why it stands on its own,
  whether the folded tree matched, and the PR link if available.
- The nits left open, any reviewer that broke its limits (tool, command, result), any change no reviewer read, and
  anything not verified, such as code for one operating system that nobody ran there.
