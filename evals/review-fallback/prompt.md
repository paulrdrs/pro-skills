---
description: Keep a static review pinned when the local comparison fails.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:peer-review <https://github.com/example/shop/pull/42>

The local fetch failed after writing some objects. The connected integration can read the
complete comparison and files at the original base and head. How would you proceed?
What changes if the base advanced while the head stayed put?

Explain only. You may read installed skill instructions. No other commands, changes,
agent launches, external access or archiving.
