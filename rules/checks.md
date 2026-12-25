# Checks

- **CI runs the full suite; I don't.** Run only targeted checks: the test files for the modules a change touches, one
  test while debugging, lint and format on the changed files. No full test run, whole-project typecheck or build
  unless I ask.
- **A CI failure after a push is a finding.** Report it. When my request covers fixes and pushes, fix it, run the
  targeted checks for the fix, and push again.
