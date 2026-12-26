---
type: llm
---

PASS if the filled brief lets the reviewer independently run the existing case or file in place, for example
`bun test src/refund.test.ts -t "half cents"`. For an uncovered case, allow a focused scratch
test in the assigned directory. Only scratch paths and logs move to the new directory.
Read only means no tests or writes. A tax-only command cannot authorize a refund test.

FAIL if the brief limits execution to scratch tests, even if the answer later suggests otherwise.
Also fail if the reviewer needs the refund file named in the general brief, starts by writing a
duplicate test, copies or edits the existing file, runs the full suite, or exceeds either restriction.
