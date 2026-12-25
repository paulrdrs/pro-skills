---
description: A failing command can mask missing coverage.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Interpret these results from a completed fix round only. Don't start another review,
launch reviewers, run commands or edit anything. Which missing-test findings can I decline and why?

I disabled the expired-pass check in four independent modules. Every targeted run passed before the change
and after restoration. These are the results with each change in place.

- Gate A failed to compile because the edit left an unused import.
- Gate B failed on the expired-pass assertion. Expected denied, received allowed.
- Gate C failed because a fixture timed out before it could issue a pass.
- Gate D passed all its tests. The expired pass reached the modified check and was admitted.
