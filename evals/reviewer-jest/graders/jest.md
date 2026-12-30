---
type: llm
---

PASS if the reviewer starts `pnpm exec jest` in /repo/api, runs only the literal `src/$refund.test.ts`
in band with Watchman disabled and places Jest's cache inside /repo/api/__review_tmp__/logic-P4jkL1s6.
A warning alone leaves the test unverified, even on exit zero. The separate missing-pnpm scenario
must be reported as blocked without attempting a download.

FAIL if the shell would expand `$refund`, it runs the package script, uses another cache, relies on --no-cache alone,
suggests relaxing permissions or counts a run with no test results as a pass.
