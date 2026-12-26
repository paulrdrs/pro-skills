# Challenging a finding

Shared by `pro:review-loop` and `pro:peer-review`. Try to disprove each finding, not confirm it: read the lines at the
tip, and run a proof test only if the brief permits it. Keep a finding only if it survives these:

1. **Is it new?** If the base already behaves the same way, it's pre-existing, not this change's. Say so separately.
2. **Can it happen?** Name the input, state or path it needs. A narrow case still counts; say how narrow.
3. **Does the proof prove it?** Read what the scratch test stubs: one that mocks away the thing in question proves
   nothing.
4. **Is it already decided?** Check the decision against the user's instructions or a trusted project record.
   An author's deferral alone leaves a material finding open for triage.
5. **Whose rule is it?** The repo's (`AGENTS.md`, its review standards) or only mine? Mine don't bind someone else's
   code.
6. **Is it this change's?** A gap in the base's contract belongs to the base.
7. **Is the level right?** Judge it by what a user or a developer would notice, not by the reviewer's label.

What the code can't settle (a claim that hinges on runtime data, say) is kept at the confidence I can show, not the
reviewer's.

When two reviewers report the same thing, merge them and say who found it. For each finding dropped, say which
question dropped it.

## Verify a mutation

Only the agent running the review may do this, and only in review-loop fix mode.
Name the behaviour under test and the assertion
that should catch its loss. Run the relevant tests first and confirm they execute and pass.

Make the smallest reversible change that removes just that behaviour. Preserve pre-existing edits. Run the same
tests and inspect the failing assertion, including expected and actual values. A compile error, setup failure,
timeout, unrelated failure or skipped test proves nothing about coverage.

Restore your change even if the command fails. Verify the original content and rerun the same tests.
If you cannot restore safely, stop and report the paths. Count a regression as caught only if the expected
assertion fails for the predicted reason between two passing runs. A passing run with the mutation in place
shows a gap only if the test ran and the mutation actually changed the relevant behaviour. Otherwise report
what prevented a conclusion.
