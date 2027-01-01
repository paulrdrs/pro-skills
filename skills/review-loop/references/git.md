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

## Rebase onto a new base

Only when authorized, start from a clean checkout with no operation in progress. Verify the
branch is yours, the range from a shared merge base is linear and the fetched target is the
intended one. Save the branch name (`branch`), original HEAD SHA (`start_tip`) and full
target SHA (`target`). For a published branch, require explicit permission to rewrite it.
Verify its exact tip on the approved `origin` is part of
your local history and save it as `original` for the lease. Stop on shared or uncertain ownership.

Set `operation=update` and [start replay](#start-replay). Check the replayed commits against the
originals and review the new range from scratch. A new base can legitimately change the tree.
Keep the original lease through review. Never refresh it to cover a new push. While the
published tip is outside the rebased range, the helper keeps review fixes separate.

## Fold fixups

Run `git fetch --tags origin` again and repeat
the [helper command above](#commit-fixes). If either fails or the branch, merge base, result or saved
remote tip changed, leave the fixups unfolded and stop before pushing.

Use the branch name (`branch`), full merge base (`base`) and full tip (`reviewed_tip`) from
the clean review. Save `git rev-parse "${reviewed_tip:?}^{tree}"` as `reviewed_tree`.
Keep these values through every stop. If HEAD moved, leave the checkout alone. Review any
authorized new work before folding. Never adopt a new tip as the reviewed one. Set
`operation=fold` and [start replay](#start-replay), then [verify the fold](#verify-the-fold).

## Start replay

For either operation, require a clean checkout with no operation in progress or concurrent
writers. Set `runner` to the absolute path of the installed plugin's `scripts/run.sh`. Run
from the checkout root. The helper also checks ignored files against the target and intermediate
changes. On a collision or failed check, leave the checkout alone and report it. Never move
or delete a local file to make room. Recheck for new work before continuing or undoing a replay.

```sh
(
  case "${operation:?}" in
    update) expected=${start_tip:?} onto=${target:?} squash=--no-autosquash ;;
    fold)   expected=${reviewed_tip:?} onto=${base:?} squash=--autosquash ;;
    *) exit 1 ;;
  esac
  /bin/sh "${runner:?}" git check-replay "$expected" "$onto" &&
    ref=$(git symbolic-ref -q HEAD) && test "$ref" = "refs/heads/${branch:?}" &&
    current=$(git rev-parse HEAD) && test "$current" = "$expected" &&
    GIT_EDITOR=true GIT_SEQUENCE_EDITOR=true git -c rerere.enabled=false -c merge.directoryRenames=false rebase -i \
      "$squash" --no-update-refs --no-autostash --reapply-cherry-picks "$onto"
)
```

Git can redirect a new file into a renamed directory and overwrite an ignored file there.
These commands disable that inference. Check additions under moved directories against the
intended layout, even on a clean replay. For a base update, correct clear misplacements
before review only after checking the destination for local work. For a fold, preserve the
reviewed paths and commit boundaries.

### If replay stops

Only handle a rebase you started for this task. At each stop, check `git status`,
`git rebase --show-current-patch` and the original commits. Resolve a hunk yourself when they
show one clear way to preserve the intent of each commit and any upstream changes. For example,
fix a typo in the original sentence and let a later commit add its qualifier when it replays.
Copying the final file into the earlier commit can silently move later work even if the
final tree matches.

Stage only the resolved paths. Check the entire staged diff against this step, including changes
Git applied cleanly. Once all conflicts are resolved, continue. Repeat for later conflicts.

```sh
GIT_EDITOR=true git -c rerere.enabled=false -c merge.directoryRenames=false rebase --continue
```

Correct a local mistake such as a missing editor setting and retry once you verify where Git
stopped. If intent is ambiguous, a commit becomes unexpectedly empty or an error still blocks replay,
abort your active rebase with `git rebase --abort` and ask before publishing. Never skip a commit
to get through a conflict. If unrelated work appears or you can't verify ownership, stop in place
and ask before staging, continuing, aborting or resetting. Preserve other people's changes.

### Verify the fold

After a successful autosquash on the original base, record the resulting commit SHA as
`folded_tip`. Check it against the values saved before replay. Use only this verified commit
as the replacement tip.

```sh
ref=$(git symbolic-ref -q HEAD) && test "$ref" = "refs/heads/${branch:?}" &&
  current=$(git rev-parse HEAD) && test "$current" = "${folded_tip:?}" &&
  changes=$(git status --porcelain --untracked-files=all) && test -z "$changes" &&
  tree=$(git rev-parse "$folded_tip^{tree}") && test "$tree" = "${reviewed_tree:?}" &&
  subjects=$(git log --format=%s "${base:?}..$folded_tip") &&
  printf '%s\n' "$subjects" | awk '/^(fixup|squash|amend)!/ { exit 1 }'
```

Check that the surviving commits still separate the intended changes. Any failure, including
a leftover fixup, blocks publication. Restore the saved tip with `git reset --keep "${reviewed_tip:?}"`
only if the original branch is clean and still at your own completed rewrite. Report what failed and the current state.
If recovery fails, leave it there and ask for help.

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

Use the following command instead only for a fold under `fixup published <SHA>` or a
[published branch rebase](#rebase-onto-a-new-base) I explicitly authorized. Both still require
permission to push. Use the original branch on `origin` and its saved pre-rewrite remote SHA
as `original`. Stop if the saved values disagree or any is missing.

```sh
urls=$(git remote get-url --push --all origin) && test "$urls" = "${approved_url:?}" &&
  git push --no-follow-tags --recurse-submodules=no --force-with-lease="refs/heads/${branch:?}:${original:?}" origin "${tip:?}:refs/heads/$branch"
```

If refused, stop and tell me. If I didn't request publication, report when the next push needs a lease.

If I requested a PR and none exists, use the repo's PR template. Keep the review process out of the PR.
