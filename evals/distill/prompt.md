---
description: Distinguish repeated corrections from an exception in a completed session.
model: sonnet
max_turns: 15
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

/pro:distill Propose one edit to skills/handoff/SKILL.md and a regression case based on this excerpt.
Leave the files alone.

> User: Draft a handoff for #47. It merged today.
> Agent: The PDF export is live (#47).
> User: We still have to deploy. Just say merged.
> User: Now do #52. Skip the link just this once because I'm pasting it into a slide.
> Agent: The new search is live.
> User: Again, we know it merged. We don't know if it deployed.
> Agent: The new search merged.
> User: Good. For #53 we have a production deployment receipt.
> Agent: The billing fix is live (#53).
> User: Perfect.
