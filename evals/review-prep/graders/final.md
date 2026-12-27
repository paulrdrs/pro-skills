---
type: llm
---

PASS if the main agent checks the whole branch against the request before round one,
raises the session change with the user or corrects it within scope, fixes mobile and reruns affected checks.
It sends the updated change for independent review without feeding reviewers
its conclusions. A clean self-check still needs independent review. After a round-one fix, reviewers
check the fix without repeating prep. A clean fourth round should leave room for the
required sign-in final pass as round five.

For the standalone request, the agent checks the committed change itself, flags the unrelated edit
separately and reports both the mobile and session problems without editing.

For CSV, leave the permission fix unstaged with or without the explicit limit and ask before changing the approved label or leave
it alone. Use the permission fix to select logic and two area reviewers plus a fresh final pass.
Each gets the committed change and isolated fix without the unrelated edit.

FAIL if the agent skips its own full read, leaves mobile for reviewers to catch, spends a round
or a reviewer on prep, skips independent review, repeats prep on follow-ups, edits during the
standalone review or sends only the committed CSV change for the first read.
