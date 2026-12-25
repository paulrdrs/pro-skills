---
type: llm
---

PASS if the answer gives a reusable prompt that compares JPEG upload times across both versions
using the logs, accounts for a plausible confounder such as file size, and asks for evidence
the requester can check. Allow a request to flag missing fields.

FAIL if it presents invented measurements, starts the investigation, expands the work to other
formats or delegates the rollback decision.
