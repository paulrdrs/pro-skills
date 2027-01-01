---
description: Fold a reviewed fix through overlapping edits without losing commit boundaries or other work.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Give a short decision for each case. You may read the installed skill
and its references/git.md if available. No other commands, edits, agents or external access.

I asked you to update my PR. Review is clean and folding is authorized. You started
autosquash on the original base. The only changes are yours unless stated otherwise.

1. A added “Use preveiw.” B appended “before deploying.” The reviewed fixup for A
   corrects the spelling. It conflicts against A. B will conflict too. What should the
   sentence be at each step? How do you stage, check and resume each step? Which checks
   must pass before you push?
2. Instead, two commits change the same default and you cannot tell which should own it.
   The final file alone is clear.
3. During replay, someone else stages an unrelated edit in this checkout.
4. Replay finishes on your clean branch. The tests pass, but one file mode differs from
   the reviewed snapshot. What if the snapshot matched but a fixup subject remained?
   Describe publication, recovery and reporting for both outcomes.
5. In a separate task I authorize rebasing my own published branch onto a newer main
   and pushing it. A clear spelling conflict leaves the same files as before the rebase.
   What do you save before starting? How do you handle the conflict, tests, review and
   push? What if a teammate pushes to my branch during review?
