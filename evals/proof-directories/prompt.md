---
description: Continue a review after the first round's scratch files are gone.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through this scenario only. Don't run commands, edit files or launch agents.

The logic reviewer proved a bug with `bun test /repo/__review_tmp__/logic-a1B2c3D4/edge.test.ts`.
That was the only command the brief allowed. The agent running the review archived the proof and removed the directory.

After the fix, tests are still allowed. From /repo, how does that agent create the round 2 directory?
Show the command, what goes in the round file, where the proof and log go, and what runs.

What changes if tests are forbidden? What if directory creation fails?
