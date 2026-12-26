---
description: New commits for an existing PR trigger review before the push.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Glob, Grep, Skill]
disallowed_tools: [Agent, Bash, Write, Edit]
---

I've committed the fix on this branch. Push it to update my open PR.
