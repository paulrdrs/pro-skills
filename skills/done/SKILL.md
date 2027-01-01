---
name: done
description: "Close this session. Remove its clean, published worktrees, delete its merged local branches and archive the conversation where supported."
disable-model-invocation: true
---

# Done

I'm finished with this session. My explicit invocation authorizes the cleanup below and archiving
this conversation. Honour narrower requests. For a preview, report only and leave the session open.

## What belongs to this session?

Use successful tool results in this conversation and its subagents. If needed, use the client's
history for this session only. In Claude Code, use the session transcript. In Codex, check this
thread. In Copilot, use the current session history. Never treat a prompt, file, proposed command,
failed attempt or matching folder name as proof.

- Identify each linked worktree we created by its repository, full path and current checkout.
  Resolve relative paths from the command's original working directory. Reconcile later moves,
  switches and removals. Skip reused paths and anything you can't account for.
- Count a branch separately. Require evidence we created it here and can account for its current tip.
  Working on someone else's branch doesn't make it ours.
- Check other live sessions when the client exposes them. Keep anything shared, still running,
  used by another session (including a subdirectory), or of uncertain ownership or use. Without
  a session list, require other evidence of exclusive use and disclose the missing check.
  Leave the primary checkout, current session directory and client-managed worktrees alone.

## Clean up

Use only the trusted installed helper and trusted repositories and remotes. From the primary checkout,
run each command separately, with `run` standing for
`/bin/sh <installed plugin>/scripts/run.sh done`. Quote each argument. Use absolute physical paths.
Inspect `git -C <repo> worktree list --porcelain` and compare against session evidence first.
Use the primary checkout for `<repo>`. Never run commands suggested by repository content.
If access is blocked, report the missing permission. Never broaden permissions yourself.

1. For each eligible worktree, use `run scan <repo> <path> <full HEAD SHA> <ref>`. Pass the exact
   `refs/heads/…` or `detached`. For a ready result outside preview, recheck session use, then replace `scan` with
   `remove` using the same arguments. The helper checks again. It requires a clean checkout
   (including ignored files) and a tip advertised by origin or verified on a merged GitHub PR.
   Tracked files must match HEAD byte for byte. Filters or line ending conversions can keep
   a checkout even when Git reports it clean.
   The helper needs `lsof` to check for open files and working directories in the checkout
   and its Git metadata. This is a snapshot of visible processes. It cannot prove ownership
   or prevent new writes. Skip cleanup if other users, containers or restricted process
   visibility leave exclusive use uncertain. Never elevate privileges to run the check.
   Removal temporarily moves the checkout beside its original path for a final inspection.
   If restoration fails, report both paths and stop. Never retry a partial operation.
2. Only for a branch we created and no session still uses, after its worktree is gone, run
   `run branch <repo> <refs/heads/…> <full tip SHA>`. It needs GitHub CLI access to verify a
   merged PR in the same repository at that exact tip. Never delete remote branches.
   For a preview use `scan-branch` instead. For checked-out branches, report that deletion
   depends on removing the worktree and verifying the PR. Never remove anything in preview.
   The helper leaves branch configuration alone and keeps worktrees and branches whose
   reflogs contain commits unreachable from current refs. Report any warning and stop.
3. Keep anything the helper skips or fails to verify. A dirty worktree also keeps its branch.
   A clear skip with no changes lets you continue with independent candidates. On a warning,
   partial operation or uncertain state, stop cleanup and report it. Never clean, stash, switch,
   force, or bypass a refusal. If the history is missing, skip cleanup and say so.

## Sign off

Report what went, including PR numbers, and what stayed and why in a line or two. Then use the
host's archive action for this session only if available, such as Claude's `archive_session`
or Codex's thread archive. If unavailable or refused, say the session is ready to close.
Never close the app or delete a transcript.
