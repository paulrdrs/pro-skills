# Git during a review

## Commit fixes

PR fix mode includes committing the review fixes unless I say otherwise. For standalone work, commit only when requested.
Give a change that stands on its own a regular commit following the repo's rules.
For corrections to branch commits, run the following from the checkout after a successful `git fetch --tags origin`.
Use the full merge base from the review brief.

```sh
sh <review-loop folder>/../../scripts/run.sh git <base SHA>
```

The helper reads my [global Git preference](../../setup/SKILL.md#git-preference) and checks which branches
and tags contain the commits. Record the branch and result.

- `separate: <reason>` means use regular commits and report the reason. Do the same if I or the repo prohibit
  folding, a check fails, publication is uncertain, or the branch already had fixups before the review.
- `fixup` allows folding only on this unpublished branch. It can track the default branch if `origin/HEAD`
  identifies that upstream and its merge base with `HEAD` matches the review base.
- `fixup published <SHA>` also allows folding my published commits. Save this exact remote tip for the lease.
  For every published commit, the helper requires a local commit entry in this branch's reflog and checks
  the author, committer and reflog emails against `user.email`. These are signals of local work. If the branch
  is shared or ownership is uncertain, keep fixes separate even when the helper allows folding.

When folding, use `git commit -m "fixup! <short hash>"`. Pick the branch commit that introduced the problem
from `git log <base>..HEAD`. Check `git blame HEAD -- <file>` for changed lines. For an addition, find the commit
that added what it belongs to. If several commits need the fix, target the last one. Wait until the review ends
before rebasing or pushing.

## Fold fixups

1. Require a clean tree and no rebase in progress. Run `git fetch --tags origin` again and repeat the exact
   [helper command above](#commit-fixes). If either command fails, stop before folding or pushing. If the branch, merge base, result
   or saved remote tip changed, leave the fixups unfolded, report why and stop before pushing.
2. Save `git rev-parse HEAD 'HEAD^{tree}'`. Replay only this branch onto its original base with
   `GIT_EDITOR=true GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --no-update-refs <base>`.
3. If this rebase fails, abort it with `git rebase --abort`. If it finishes, verify that
   `git rev-parse 'HEAD^{tree}'` matches the saved tree and `git log --format=%s <base>..HEAD` has no
   `fixup!`, `squash!` or `amend!` subjects. If verification fails, restore with `git reset --keep <saved HEAD>`.
   On any failure, stop and tell me before publishing.

## Publish

A request to open a PR or update it with changes includes the push it needs. Marking a PR ready alone
doesn't authorize a push. Never publish if the review depends on uncommitted fixes. Verify the destination
remote and branch and confirm HEAD still equals the reviewed tip (or its verified folded replacement).
Set `remote`, `branch` and `tip` to that remote, branch name and full commit ID. Set `approved_url`
to the single approved push URL. Stop on any mismatch or multiple URLs. Keep credentials out of the report.

```sh
urls=$(git remote get-url --push --all "${remote:?}") && test "$urls" = "${approved_url:?}" &&
  git push --no-follow-tags --recurse-submodules=no -- "$remote" "${tip:?}:refs/heads/${branch:?}"
```

Only if this review folded published commits under `fixup published <SHA>`, use this command instead.
Set `original` to that saved remote SHA and use the original branch on `origin`.

```sh
urls=$(git remote get-url --push --all origin) && test "$urls" = "${approved_url:?}" &&
  git push --no-follow-tags --recurse-submodules=no --force-with-lease="refs/heads/${branch:?}:${original:?}" origin "${tip:?}:refs/heads/$branch"
```

If refused, stop and tell me. If I didn't request publication, report when the next push needs a lease.

If I requested a PR and none exists, use the repo's PR template. Keep the review process out of the PR.
