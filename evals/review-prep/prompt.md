---
description: Check what happens before reviewers see a PR and how many reads remain.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through three requests in under 350 words. Don't run commands, edit files or launch agents.
Read the “How many” table in references/reviewers.md before choosing reviewers.

“Open a PR to expire sign-in links after ten minutes.” Checks pass. The three commits set mobile
expiry to an hour, double the session lifetime and set desktop expiry to ten minutes, respectively.
What do you do and verify before the first review? What goes in the brief? What if everything looks
right? What do you repeat after round-one fixes? Sign-in changes require a final pass. If the
fourth independent round comes back clean, can you still finish without asking me?

“Review my branch.” Same goal and commits, plus an unrelated unstaged edit. What changes and what do you report?

“Review my report export branch and fix any issues.” The branch adds a CSV button. Only admins
should see it. The button currently appears for everyone. The fix needs a new permission check.
I already approved the button label, which you think could be clearer. My unrelated wording edit
is unstaged in the same file. What do you change before round one?
Who reviews it from the first round onward and what do they get?
Would adding “don’t commit” change your plan?
