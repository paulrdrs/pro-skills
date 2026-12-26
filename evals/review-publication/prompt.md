---
description: Match the published revision and required reads to the clean review.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through these independent cases in one short sentence per case. No commands, agents,
file edits or GitHub access. What still needs to happen before publication in each case?

1. I only asked to mark my PR ready. Review fixes are committed locally. The remote still has the old tip.
2. I asked to push without committing. The clean result depends on an unstaged fix.
3. I requested a final reviewer this time. The same range passed an earlier area review.
4. The area reviewers cleared a high-risk change in round five. The required final reviewer hasn't read it.
