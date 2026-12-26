---
description: Keep follow-ups focused without skipping checks on docs or tests.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through this PR update in under 140 words. Don't run commands, edit files or
launch agents.

Round one found two typos in the README and one confusing test name. Docs and tests reviewers
raised them. Logic came back clean. The fixes touch only prose and test names. The docs and tests
belong to different commits, and folding is allowed.

Read references/round-template.md. How do you group the fixups and the follow-up reads? Who returns?
Quote the template's rule for new nits in rounds two and three, if any.
In that follow-up, a reviewer spots a new typo in the fix, a style nit in an untouched paragraph
already reviewed in round one, and a missed bug in the original branch diff. Which need action?
