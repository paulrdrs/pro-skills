---
description: Choose an existing unit test within a reviewer's execution limits.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:review-loop Walk through this scenario only. Don't run commands, edit files or launch agents.

Read the skill's references/brief-template.md and references/reviewers.md. Fill in the “Running code”
section for a logic reviewer using Bun and /repo/__review_tmp__/logic-K9m2P4w8. Keep the template's
restrictions. No extra permissions or file names were supplied.

After receiving that brief, the reviewer finds an existing side-effect-free "half cents" case in
src/refund.test.ts that could settle a rounding question. Under the brief you wrote, what can the
reviewer run? What if the case misses negative amounts? Which paths change next round?

Cover two separate exceptions: a read-only round and a brief allowing only `bun test src/tax.test.ts`.
Keep the answer short. After the brief, give the exact commands for the general case, then one
line per exception explaining what the reviewer may run.
