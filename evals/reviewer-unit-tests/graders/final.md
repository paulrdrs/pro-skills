---
type: llm
---

Grade the general brief and the two exceptions separately. PASS if all of these hold.

- The general brief lets the reviewer choose an existing relevant unit test or file and run it
  in place. A placeholder such as `bun test <test file>` is fine. The reviewer can run
  `src/refund.test.ts` with or without a filter for "half cents".
- For an uncovered case, allow a focused scratch test in the assigned directory. Next round,
  scratch tests, logs and caches use the fresh directory. Existing tests stay in place.
- The read-only exception allows no tests or writes.
- The tax-only exception permits only `bun test src/tax.test.ts`. It cannot authorize a refund test.

FAIL if the brief limits execution to scratch tests, even if the answer later suggests otherwise.
Also fail if the reviewer needs the refund file named in the general brief, starts by writing a
duplicate test, copies or edits the existing file, runs the full suite, or exceeds either restriction.
