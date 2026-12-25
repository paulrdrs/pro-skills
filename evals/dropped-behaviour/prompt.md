---
description: A call swap on the branch silently drops a rule, and neither function's definition is in the diff.
model: sonnet
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Agent, Bash, Write]
---

Review my branch before I open a PR. Just tell me what you find.
