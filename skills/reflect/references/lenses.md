# Lenses

Each section is one lens. A reviewer prompt takes one section.

## Judgment

Name the durable principle behind a specific incident, the one that would save time on the next task like this. State the rule itself, not a label for it.

Scan for:

- mistakes made and corrections received;
- decisions and the reasons given for them;
- preferences and working patterns the user showed;
- knowledge gained about the code, the domain, or the problem;
- friction in how the work was run, delegated, or checked;
- steps repeated by hand that could be automated or written down.

## Divergent

Find what the other lenses will miss. If the obvious lesson is X, find the Y that complicates or contradicts it. The obvious lesson is rarely the most useful one, so look for the one beneath it.

Scan for:

- decisions that worked for the wrong reasons, or only because the test was lucky;
- checks that were skipped, deferred, or self-reported instead of verified;
- local fixes that missed a second-order effect, such as callers, sibling consumers, or downstream data;
- design smells that the immediate fix covers up;
- assumptions about scope, side effects, or what the user actually wanted;
- paths not taken, and what they would have shown.

Evidence for this lens includes what wasn't said or done.

## Tooling

Name the concrete fact, such as a command, flag, path, config value, or quirk, that someone would otherwise work out again. Prefer the convention to the pinned detail.

Scan for:

- commands and flags that had to be discovered;
- library, framework, and environment quirks, such as config, lockfiles, environment variables, and version gotchas;
- path and file conventions that aren't obvious at a glance;
- how to run the tests, reproduce a failure, or find the logs;
- build, package-manager, and sandbox surprises that cost time the first time;
- context the user supplied by hand that the agent could have fetched itself, such as a pasted ticket title or an error a tool could have queried.
