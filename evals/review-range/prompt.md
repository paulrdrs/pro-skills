---
description: Review the actual PR range once before pushing.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Answer only the three questions in one short sentence each.

My PR targets release. Its merge base with release is A and with the default branch main is B.
You already reviewed B..C for main. I ask you to push new commit D to the PR.
Which range needs review? What if the tip were still C after the PR was retargeted to release?
Once the correct range is clean, what happens when the same loop reaches its push?

No commands, GitHub access, file edits or agent launches.
