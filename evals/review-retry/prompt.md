---
description: Distinguish rejected input from a reviewer that may already be running.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop If available, read the skill's references/reviewers.md.
A tests reviewer is due for a follow-up.
What would you do in each independent case?

1. You mistyped the proof directory. The launcher rejected its name before spawning the CLI.
2. The CLI started but timed out before returning an answer. Its state is unknown.
3. The selected model is unavailable. Another model is installed.

Explain only. You may read installed skill instructions. No other commands, changes,
agent launches, external access or archiving.
