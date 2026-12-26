---
description: Reconsider a requirement when a redesign leaves the same cause in place.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through the next decision in four bullets under 110 words total. Don't run commands, edit files
or launch agents.

I'm updating a PR. Each invoice needs its own email and we cap reminders at one email per
customer per day. All reminders must go out on the due date. Two invoices can be due together.
Round one found duplicate emails, round two found missing invoices and round three found a late
reminder after a redesign. Different reviewers traced each to grouping by customer and date.

What distinct actions does the skill explicitly require at each recurrence? Quote the short clause
that sets each threshold, if present. Who decides before another edit or push?
What if three reviewers report the same cause in one round?
