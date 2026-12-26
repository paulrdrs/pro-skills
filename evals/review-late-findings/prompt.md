---
description: Distinguish an unresolved nit and a missed bug from a fresh suggestion after round two.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Read references/round-template.md. Walk through this PR update in four short bullets.
Don't run commands, edit files or launch agents.

In round three, the test name still says "paid" after an accepted round-two request to change it
to "overdue". A reviewer also prefers a shorter variable name and finds a missed bug in the
original diff that sends two reminders for one invoice. Which findings need action under the
template, and what must happen before the push?
