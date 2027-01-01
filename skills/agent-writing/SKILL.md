---
name: agent-writing
description: "Use before writing, editing or reviewing instructions an agent will follow, even a short section. This includes AGENTS.md, CLAUDE.md, SKILL.md, subagent briefs and prompts. For developer documentation use pro:technical-writing."
---

# Agent writing

Start with the decision the instruction should change. Assume a capable model already knows the tools
and common techniques. Keep the facts, preferences and failure cases it couldn't infer from the task or repo.

## Choose what to specify

- **Outcome.** Describe what I need back and what would prove it. A reviewer should be able to check
  a finding against a concrete input, the expected result and the result at the reviewed revision.
- **Boundaries.** State which inputs are trusted and what may change. Give the agent room to fix
  routine failures and verify the result within those limits. Name the decision that needs me
  and which work can continue without it. Keep hard limits explicit.
- **Method.** Require a specific sequence when order matters. For example, check the PR head again after
  approval and before posting. For judgment calls, give the decision criterion and let the agent choose
  how to satisfy it.
- **Evidence.** Distinguish a verified result from an inference or an unavailable check. Say what to do when
  evidence is incomplete if guessing would change the outcome.

For a delegated task, give the agent the scope, the available evidence and the expected handoff. For an
independent assessment, leave out the conclusion you expect. For parallel edits, make ownership clear.

## Keep the instructions easy to find

Put a rule where it applies. Keep repo conventions in the repo, personal defaults in settings and reusable
procedures in skills. Link to a shared rule with a reason to read it. Move occasional detail behind that link.
When a check is deterministic and repeated, prefer a tested helper over asking the agent to reproduce it.

For a skill, use [skill mechanics](references/skill-mechanics.md) to choose when it loads. For prose or taste,
one before-and-after example often explains the preference better than a list of forbidden words.

## Check the edit

For reusable instructions, try a realistic request and a nearby case where the rule should stay out of the way.
Check what the agent would do, including any tool calls or changes outside the task. Where possible,
compare against the previous instructions on the same input. Report which cases you actually ran.

Cut advice that makes no difference. Keep an existing preference unless the user changes it or the evidence
shows the wording works against it. Avoid turning a one-off correction into a permanent rule.
