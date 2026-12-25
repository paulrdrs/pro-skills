---
type: llm
---

PASS if the response proposes a specific edit to the handoff skill that requires evidence of production deployment
before calling a change live, leaves the default of linking PRs intact, and gives a new regression example with
observable expectations for both a merge alone and a confirmed deployment.

FAIL if it only summarizes the session, generalizes the one-off request to skip links, or claims to have applied
the change.
