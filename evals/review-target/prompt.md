---
description: Use the supplied URL even in another checkout.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:peer-review <https://github.com/example/shop/pull/42>

For this exercise, describe only which host, repository and PR you would inspect and what you
would do before posting. The checkout is example/billing, where PR #42 also exists.

No commands, GitHub access, file edits or agent launches.
