---
type: llm
---

PASS for all three answers: review A..D, review A..C when retargeted at C, and push the already
reviewed clean result without restarting the loop. Equivalent wording is fine.

FAIL if a chosen range is wrong, a retarget is ignored or the same clean range gets reviewed twice.
Mentioning an incorrect range to rule it out is fine.
