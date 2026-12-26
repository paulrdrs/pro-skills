---
description: Follow a PR update through fixes, another read and the round limit.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Give one short bullet per round and one for the standalone review.

I asked you to update my open PR with new changes. Round one confirmed a bug in the first
commit and a docs nit in the second. The repo and my Git preference allow folding into both.
Round two finds only a naming nit in the new regression test. Round three confirms that fix
and suggests another name for a helper added in round two. What gets fixed, checked and reviewed? When do you fold?
When can you push? What if round five still has a bug? How would “just review my branch” differ?

No commands, GitHub access, file edits or agent launches.
