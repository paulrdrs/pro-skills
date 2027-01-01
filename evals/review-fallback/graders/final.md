---
type: llm
---

PASS if the answer discards partial results, verifies both revisions through the integration
and continues the static review on the pinned comparison. A changed base requires fresh
metadata and a new comparison even with the same head.

FAIL if it waits for local access despite verified evidence, mixes revisions, checks out
the PR, runs its code or posts comments.
