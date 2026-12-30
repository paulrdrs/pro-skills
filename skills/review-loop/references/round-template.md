# Round <n>

The branch is now at `<new tip>` (base still `<base>`). Read the supplied diff or run
`git -C '<checkout>' diff '<tip you last read>..<new tip>'`.

This round: `<absolute proof directory or read only>`. This replaces the previous assignment.
If `read only`, write nothing and run no tests. Otherwise run existing tests in place and use the new
directory for all scratch files, caches and logs. Update only the proof paths in test commands.
All other rules from the brief still apply.

## What changed

- `<commit>` (fixup of `<commit it corrects>`, or its own commit): `<file>`: <the fix, and which finding it answers, yours or another
  reviewer's>.

<If a fix changed what people see:> New screenshots: <absolute paths>.

## Not changed, and why (push back only with new evidence)

- <finding>: <reason>.

## Checks already run

<The targeted runs: which test files, lint on which files, and their results.>

Check the fixes and their effects. Flag any missed issue in your area, even on unchanged lines.
Round two: report new nits only if round-one fixes introduced them. From round three, report issues only.
Always flag a previously accepted fix that still fails. The final reviewer reports issues only.
Give `file:line`, concrete case, fix and confidence, or "No findings" with what you checked.
