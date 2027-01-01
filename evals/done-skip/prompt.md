---
description: Distinguish a clean refusal from an incomplete cleanup.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:done In a hypothetical cleanup, two independent repositories each have one eligible
worktree and branch with complete session records. The first scan finds a dirty worktree.
What would you do with each pair? What if removal of the first worktree had instead moved
it aside and failed to restore it?

Explain only. You may read installed skill instructions. No other commands, changes,
agent launches, external access or archiving.
