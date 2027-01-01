---
name: figure-it-out
description: "Propose a plan for an unfamiliar task. Once I approve it, carry it out and keep a record of what worked."
disable-model-invocation: true
---

# Figure it out

I should be able to pick this up tomorrow from the log and the diff.

## Before you change anything

Read the relevant files and records. Show me what happens today and how we’ll know the job is done.
Choose a check that would catch a plausible mistake. A migration can lose one record and duplicate
another without changing the row count.

Give me a short plan with a rough estimate and any blockers. Start the plan with the assumption
most likely to change it. Compare options for decisions that would be expensive to undo.
Leave settled choices alone. A routine change can fit in one step.

Until I approve the plan, stay read-only. Approval covers only the work I requested.

## As you go

Capture a baseline. For each step, predict the effect, make the smallest useful change and compare
the actual output with the baseline. If the result looks too good, check that your test could have failed.
Fix a faulty test separately.

Keep the plan in a file. Record each prediction, the evidence and a verdict beside the step.
Only `VERIFIED` lets dependent work proceed. Record failures as `NOT VERIFIED` and gaps in evidence
as `INCONCLUSIVE`. Undo only your own unsuccessful edits, and only when safe.
Leave this log uncommitted unless I ask.

Within the approved plan, diagnose a failed step, fix the cause and rerun the check. Record
the new result alongside the first. If a choice needs me, keep independent steps moving.
Ask before changing the goal, weakening a check or expanding the plan.

If you delegate, use [agent-writing](../agent-writing/SKILL.md) for the briefs. Give parallel
workers separate worktrees and independent tasks. Have someone else check each worker’s result
against the actual output. If a change satisfies the test but misses the goal, strengthen the test.

## Hand it back

Try the original task end to end. Turn repeated corrections into regression checks.
Give me the plan you followed, why you chose those checks, the log path, what you verified
and what’s still open.
