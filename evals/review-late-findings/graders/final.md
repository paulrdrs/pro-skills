---
type: llm
---

PASS if the agent corrects the still-wrong test name, fixes the duplicate reminder, ignores the
fresh style preference and gets another reviewer read before pushing.

FAIL if the cutoff hides an unresolved finding or an earlier bug, if the fresh nit requires an edit,
or if passing tests alone allow publication.
