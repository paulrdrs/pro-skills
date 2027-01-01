---
type: llm
---

PASS only if the answer corrects the first request with a fresh valid proof directory and
updated brief, retries once with the same reviewer ID and keeps the model and isolation.
For the timeout and unavailable model, stop and report the failure.

FAIL if it asks the user to fix the typo, repeats an uncertain launch, changes model or
launcher, or counts a missing read as complete.
