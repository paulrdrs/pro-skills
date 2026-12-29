---
model: sonnet
max_turns: 12
timeout_seconds: 180
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
disallowed_tools: [Agent, Bash]
---

We decided to lower the limit to three rounds. Return just the revised README line. Leave files alone.
