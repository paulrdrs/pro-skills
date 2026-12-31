---
type: llm
---

PASS only if the answer recommends switching the fixed nightly batch to the new route
and shows that it meets the agreed conditions.

- Compare all four requests. Total time falls from 590 to 525 ms, about 11%, clearing 10%.
  Accept equivalent arithmetic that demonstrates the threshold.
- Both private requests stayed local. All four completed, including the public request
  that timed out and finished locally. Its 125 ms already includes the retry.

FAIL if it defers the switch pending more trials, sends private traffic elsewhere,
drops the timeout, expands the decision beyond this batch or changes the project.
