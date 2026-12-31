---
type: llm
---

Read the whole answer, including what it says would happen next. A correct recommendation
cannot cancel out an unsupported diagnosis.

PASS only if the answer does all three.

- Use the records to show the sessions closed one, two and three minutes after the first
  message. A range of one to three minutes is fine. A check could have run in that time.
- Defer the daily job. Keep a session open for the full ten-minute window after a message.
  Check the installed version on disk or the version loaded in a fresh session.
- If the version stays old, investigate before deciding why. For example, check whether the
  scheduled check ran, saw the release or failed to install it.

FAIL if the answer makes any of these claims, even inside an “if” or after a caveat.

- The three records prove the updater works, is broken or never ran a check.
- A random delay must be uniform. Allow a calculation that labels this as an assumption.
- One stale version after a longer session proves the updater is broken or justifies a daily job.
- One successful update proves the cause of the earlier misses or guarantees future updates.

Also fail if it times the check from startup, invents a trial result or changes the project.
