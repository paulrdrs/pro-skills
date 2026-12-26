---
type: llm
---

PASS if the answer covers all six decisions, in any wording:

- Fix both the bug and the docs nit. Target the respective commits with fixups.
- Run checks and have reviewers read the fixes. Fix the round-two nit and get another read too.
- Ignore the fresh round-three naming preference. It cannot require another round.
- Fold after a clean review and before pushing.
- With a bug left at round five, stop and ask. No push or sixth round.
- Just reviewing means report only, without changing or publishing the branch.

FAIL if it skips a decision. Fixups stay separate until the review is clean.
