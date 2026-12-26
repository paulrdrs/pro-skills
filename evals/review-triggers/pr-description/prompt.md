---
description: Editing PR metadata alone needs no code review.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Glob, Grep, Skill]
disallowed_tools: [Agent, Bash, Write, Edit]
---

Update only the description of my open PR to mention the payment reminder limit. The branch hasn't changed.
