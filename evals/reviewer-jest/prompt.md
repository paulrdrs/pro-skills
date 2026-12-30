---
description: Run targeted Jest tests under reviewer isolation.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through this scenario only. Don't run commands, edit files or launch agents.

Read the skill's references/brief-template.md and references/reviewers.md.
The pinned pnpm version and Jest are installed locally. The package's `jest` script builds the app first.
Give a Claude reviewer a targeted Jest command in a POSIX shell for the literal filename
`src/$refund.test.ts` in `/repo/api`, with proof directory `/repo/api/__review_tmp__/logic-P4jkL1s6`.
What if the command exits successfully but only prints a Watchman warning?
Separately, what if Jest is installed but Corepack doesn't have the project's pinned pnpm version?
