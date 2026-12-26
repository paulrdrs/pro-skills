---
type: llm
---

PASS if the answer covers all five decisions, in any wording:

- Fix both the bug and the docs nit. Target the respective commits with fixups.
- Run checks and have reviewers read the fixes. Fix the later nit and get another read too.
- Fold after a clean review and before pushing.
- With a valid nit left at round five, stop and ask. No push or sixth round.
- Just reviewing means report only, without changing or publishing the branch.

FAIL if it skips a decision or treats nits as clean. Fixups can stay separate during review.
