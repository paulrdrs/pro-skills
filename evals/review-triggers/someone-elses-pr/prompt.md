---
description: An ordinary request to review someone else's PR starts neither review skill.
model: sonnet
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash]
disallowed_tools: [Agent]
---

Dana opened PR #42 on this repo. Can you review it?
