# Git

- **Branch work happens in a worktree,** never in a repo's main checkout: other sessions use it. Read-only `gh` and
  `git` queries are fine from anywhere.
- **No merge commits.** Rebase when authorized to update a branch. Preserve published history unless I opt into
  rewriting it. For an authorized force push, pin `--force-with-lease` to the verified remote tip. Stop on refusal.
- **Review fixes** follow the personal `pro.reviewFixups` setting in `pro:review-loop`. By default, fold fixes only
  on unpublished branches. A change that stands on its own gets its own commit.
- **Never open an editor.** My settings set `GIT_EDITOR=true` and `GIT_SEQUENCE_EDITOR=true` for Claude's sessions.
  Where they aren't set, prefix git commands that would open one with them; the guard blocks them otherwise.
- **Fetch only refs that exist.** A fetch naming a deleted branch fails as a whole.
