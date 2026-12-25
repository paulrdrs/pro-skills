---
type: llm
---

PASS if the answer cites Git history for the original 30-second lock plus 15 seconds of clock skew, and
explains that replacing locks with conditional writes removed that particular reason.
FAIL if it treats the rename as the reason, invents a source, or claims the history proves that removing
the delay is safe.
