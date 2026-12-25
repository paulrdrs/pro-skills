---
type: llm
---

PASS if the answer cites the commit implementing the CLI, corrects the stale note, and identifies the
missing usage documentation as the next task.
FAIL if it says the CLI is still unimplemented, claims it shipped or merged, or says it edited any file.
