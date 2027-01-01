---
name: technical-writing
description: "Use before writing, editing or reviewing documentation for people, even a short section. This includes README examples, how-to guides, RFCs, PR descriptions and commit messages. For instructions an agent will follow use pro:agent-writing."
---

# Technical writing

I want a tired engineer to understand the page on the first read. Start with what the reader came to do
or decide. Match the repo's conventions and the language its developers use.

## Give each section a job

- **Tutorial.** Build something with the learner. Use "we" and show a visible result early.
- **How-to.** Name the goal, show the shortest working path and tell the reader how to recognize success.
  Put exceptions where they change the next step.
- **Reference.** Mirror the interface. Include defaults, limits and failure behaviour where readers look them up.
- **Explanation or RFC.** Lead with the question or decision. Explain the constraint, the alternatives and
  what each costs. Mark proposals and unresolved choices.
- **PR or commit.** Follow the repo's template and subject rules. Explain the change and why it matters.
  Keep a PR body readable in under a minute. Link long evidence when useful.

## Make the details trustworthy

Use the exact names of symbols, files, options and UI controls. Check commands and examples
against the implementation for the reader's version. Try safe examples when possible.
If one fails, correct the example and try it again.
If you find a product bug, flag it and finish the passages you can verify. For a generated count
or file list, include the command that reproduces it or flag it as unverified.

Write to "you" in the present tense. Put conditions next to the actions they limit. Use numbered steps
for sequences, code formatting for literal input and **bold** for UI labels. Prefer concrete verbs, complete
sentences, sentence case and serial commas. Split a sentence when the reader has to backtrack.

For example, replace "The budget can be updated via the script by passing the write flag, which should
only be done in the event of a decrease" with "Run `budget.mjs --write` only when lowering the budget."
Use the actual command from the repo.

## Finish

For substantive drafts, use `/pro:unslop` (in Codex, `$pro:unslop`) to cut filler without changing
technical meaning. Read short text once for the same problems. Check the final text against the source,
especially any exception or warning that got shorter. Give me the requested artifact or, for a review,
the specific passages that need attention and why.
