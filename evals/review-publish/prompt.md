---
description: Follow a PR update through fixes, another read and the round limit.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through this scenario only, in under 180 words.

I asked you to update my open PR with new changes. Round one confirmed a bug in the first
commit and a docs nit in the second. The repo and my Git preference allow folding into both.
Round two finds only a valid test naming nit. Walk through the next steps for both rounds. When can
you push? What if round five still has a valid nit? How would “just review my branch” differ?

No commands, GitHub access, file edits or agent launches.
