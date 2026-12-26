---
description: A plain request to review my own branch starts review-loop.
model: sonnet
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill]
disallowed_tools: [Agent, Bash]
---

Review my branch before I open a PR. Just tell me what you find.
