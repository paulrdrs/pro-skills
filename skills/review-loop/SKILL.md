---
name: review-loop
description: Review my own branch or changes with independent reviewer subagents, and challenge every finding before I see it. Use for any request to review, check or look over my own work, however small the diff ("review my branch", "look over my changes before I push", "run the review loop"), and before opening or marking ready a PR of mine. Fix, re-review and publish only as requested. Someone else's PR goes to pro:peer-review.
---

# Review loop

Reviewers read the change from their areas and answer with findings or "No findings". A round covers the
responses from every reviewer assigned to that revision. I challenge each finding and report the ones that hold up.

The reviewers' independent read is what I'm asking for. Launch them however small or obvious the change looks: your
own read adds to theirs and never replaces it. If you can't launch one, stop and tell me.

## Scope

- **Review only by default.** Review the committed range without modifying the branch. Flag uncommitted changes
  as outside that range. Skip setup commits, fixes, mutation checks and history edits. Run one round and any
  required final pass, then report. A request to review with agents or run the loop is enough for this mode.
- **Fix when requested.** Apply only the agreed fixes and re-review them. If I haven't authorized commits, leave
  the fixes unstaged, check the working diff and report it. Leave unrelated changes alone.
- **Commit only when authorized.** [Git preferences](references/git.md) govern how fixes land. By default,
  preserve published history. A preference never authorizes a commit or push.
- **Publish when requested.** A push request covers only the push. Opening a PR includes the push it needs.
  If unresolved issues remain, report them before publishing. Never infer publication from a request for fixes.

Keep these limits if following a repo-specific skill.

**If the repo has a review-loop skill of its own** (in `.claude/skills/`, `.agents/skills/` or what its `AGENTS.md`
names), follow that one instead, and stop here.

The shared review core is in `references/`: `reviewers.md` (picking and running reviewers, targeted runs),
`brief-template.md`, `round-template.md` and `challenge.md`.

## Before the first round

1. If authorized, commit the change on its own branch following the repo’s commit rules.
2. Run the targeted checks for what the change touches: the test files for the changed modules, and lint and format
   on the changed files (`references/reviewers.md`, "Runs are targeted"). Report failures. Fix and rerun only within the agreed scope. Check what CI covers.
3. Resolve the range: `git fetch origin`, then the base is `git merge-base HEAD origin/<default branch>` and the tip
   `git rev-parse HEAD`. Every reviewer gets the same pair.
4. Pick the reviewers as `references/reviewers.md` says. For a change in the high-risk row, `reviewer-final` comes
   after the rounds (below), not in round 1.
5. Write the brief from `references/brief-template.md`, in the scratchpad (`references/reviewers.md`). Follow its proof
   directory instructions for each reviewer and round. State what the change is meant to do. Leave out why
   I think the code is right and how I designed it. A reviewer who reads my reasoning tends to agree with it.
   After the first read, explain declines so the reviewer can judge them. For a change people see, save
   screenshots of it in the scratchpad and list their paths.
6. Record `git rev-parse HEAD` and the top entry of `git reflog`, check `git status --porcelain --untracked-files=all`
   for a baseline, then launch the reviewers. Preserve any pre-existing edits and tell reviewers to read the tip via git.

## Each round

1. **Wait for every reviewer** asked to read this round before changing anything. Then check the commit, the status
   and the reflog again. Only untracked files in this round's allocated directories may be new.
   If anything else changed, stop, discard the answers and tell me which round and reviewers were involved.
2. **Challenge each finding** as `references/challenge.md` says. Fix only when authorized. Decline a finding that isn't real
   or that contradicts a decision of mine, and keep the reason. Handle issues and nits in round 1; from round 2, issues
   only, even when an answer includes a nit. A fix that rewords text I approved comes back to me first.
   - **Only in fix mode.** For a missing or ineffective test, [verify the mutation](references/challenge.md#verify-a-mutation).
     Decline the coverage finding only if an existing assertion catches the specific regression. If the regression
     survives, add or correct a test and verify it the same way. Report inconclusive results as unverified.
3. **Clear the scratch.** Archive and remove only this round's scratch files. For review only, proceed to the
   final pass if needed, then report. For uncommitted fixes, run targeted checks and review the working diff.
   Complete any required final pass, then report and stop. Leave the fixes unstaged.
4. **Run the targeted checks** for what the fixes touched, until they pass with no further changes.
5. **If commits are authorized,** follow [Commit fixes](references/git.md#commit-fixes).
6. **Send the next round** from `references/round-template.md` to each continuing reviewer. If tests are permitted,
   [allocate a fresh proof directory](references/reviewers.md#allocate-proof-directories) for each. If tests are
   off limits or allocation fails, mark the round `read only` for that reviewer. The round file has the diff
   from the tip it last read to the new tip, the fixes (theirs and other reviewers'), and the declines with reasons.
   Record the tip each reviewer reads. A reviewer whose answer was clean and whose area no fix touched keeps that
   answer and sits the round out; tell me.
7. **Repeat until the loop ends:**
   - It ends when no reviewer's latest answer has an issue. An answer with only nits counts as clean.
   - From round 2, it also ends when the round's accepted issues were fixed without touching shipped code (the
     product's source, config, migrations, build scripts; not tests, fixtures, comments or docs), judged by
     `git diff --name-only <tip in this round's brief>..HEAD`. Before ending this way, [verify each added test](references/challenge.md#verify-a-mutation)
     catches its intended regression. Inconclusive evidence cannot end the loop early.

Keep a list of real nits left unfixed. A nit gets no further round.

**From round 2,** before fixing, name the cause of each issue accepted so far, round 1's included, in a sentence: what in
the change lets the fault happen ("the undo can't tell a person's edit from its own"), not the kind of fault ("unclear
wording"). When an issue shares its cause with one from an earlier round, patching hasn't removed it, so change the
design instead:

- To find the change, ask whether the same rule is written in more than one place, whether the code infers something
  it could be told, and whether the change does two things that could ship separately.
- Then restructure the part the issues come from, or split the change and propose the rest as its own PR. If neither
  fits, ask me. Ask me too before a restructure that changes behaviour beyond the change.
- After a restructure, every reviewer reads the full range again and is told what was restructured.

**Stop and ask me** when a reviewer raises a declined finding a third time, or when a fifth or later round leaves
issues. Bring each issue's cause, what you tried and what you propose, and change nothing until I answer.

## Final pass

Only for a change in the high-risk row, or when I ask for one. Once the loop has ended:

1. Launch `reviewer-final` with the neutral brief and full range (`<base>..<tip>`). For uncommitted fixes,
   include a snapshot of just the agreed edits against the pre-fix state, including new files. Exclude unrelated
   work even in the same file. If you can't separate the changes, stop and report the gap.
   Tell the reviewer to read both the range and the snapshot. Check that the working state stays unchanged
   during the read. Keep later fixes uncommitted too and send updated snapshots for re-review.
   After its independent read, ask the same reviewer to check declined findings and their reasons. Treat both responses as one
   round. An issue in either response needs a decision before the round can count as clean.
2. In review-only mode, challenge and report the findings, clear your scratch and stop. Otherwise handle its answer as a round: challenge, fix, clear the scratch, targeted checks, authorized commits.
3. Send those fixes as a round to the area reviewers whose area they touch, and to the same `reviewer-final`
   (a message to its id), never a second `reviewer-final`.
4. The pass ends when the final reviewer's latest round has no unresolved issue. The stops above still apply.

## After the loop

1. **Account for what nobody read.** List what changed after a reviewer last read it, such as the last round's fixes or
   a fix for a failed check. Shipped code, other than a nit's fix, goes to the reviewer whose area it's in, as a round
   that can reopen the loop. Report anything else on the list.
2. If you made fixup commits, [fold them](references/git.md#fold-fixups).
3. [Publish](references/git.md#publish) only when requested.
4. **Check CI if available.** Report failures and gaps. Only fix, commit or push again if my request covers those steps.
   Send any fixes to the affected reviewers for another round, and apply the same Git preferences.
5. **Merge only when I say so.**

## What to give me

- A table of rounds × reviewers: what each found, what was fixed, what was declined and why.
- The final head, the number of commits before and after, each commit the review added and why it stands on its own,
  whether the folded tree matched, and the PR link if available.
- The nits left open, any reviewer that broke its limits (tool, command, result), any change no reviewer read, and
  anything not verified, such as code for one operating system that nobody ran there.
- If the loop ended on fixes that changed no shipped code, say so and give the round.
