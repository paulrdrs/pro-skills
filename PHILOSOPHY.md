# What belongs in Pro Skills

These are the preferences I bring to everyday engineering work. I design for the strongest models I use
in Claude Code, Codex and GitHub Copilot. When the model changes, I want to know which instructions still help.

## Write down what the model can’t guess

I want an independent review even for a two-line change. The model decides where to look.
I decide which comments get posted.

## Know when to stay quiet

A disputed invoice can be overdue. It belongs in the report. The bug is
[sending the customer a reminder](evals/dropped-behaviour).

If every test has a bug, a reviewer that always complains can score 100%.
That’s why I [test clean changes too](evals/clean-review).

## Keep the test

When I switch models, I [run the same cases](CONTRIBUTING.md#run-the-evals) with and without the skills.
If the model gets it right on its own, I can delete the instruction. The test tells me if I need it back.
