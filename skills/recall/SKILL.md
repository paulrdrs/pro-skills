---
name: recall
description: "Pick up where you left off in this workspace with a short, verified update and one next move."
disable-model-invocation: true
---

# Recall

Rebuild enough context to resume work. Read and report only. Write nothing to files or memory.

Use the topic, time window and sources I name. With no topic or dates, cover the last seven days.
Stay in this workspace unless I explicitly ask for another. If I supply a handoff, start there.

## Reconcile plans with what happened

Start with the newest relevant conversations by modification time. Search before reading whole threads.
Skip helper sessions, tests and evals. Follow an older thread when it changes the status, explains a
decision or prevents repeating a failed approach. Honour an explicit request for the full history.
If chat history is unavailable, say so and use the records you can reach.

Check consequential claims against the working tree, Git history and relevant PRs or tickets. Look for
reverts and later corrections. A chat records intent. A commit shows what landed locally. Neither proves
deployment. If two records disagree, cite both and explain which one settles the question.

If one thread runs cold, mark the gap and finish the others. Stop once further research is
unlikely to change the status or next move. Investigate a decision only when it affects that move.

## Give me one screen

Lead with where things stand, including the scope you checked. Give each thread one line with the most
specific status you verified, such as `[merged #42]`, `[reverted #51]`, `[open PR #27]`, `[committed abc1234]`
or `[in flight branch]`. For uncommitted changes, say whether you saw them work. Mark work as planned,
dropped or unknown when the evidence warrants it. Flag anything still unpushed or unverified.

Cite the chat ID, commit containing the work or other source next to the claim. Include recurring problems
and failed attempts only when they affect what comes next. Cut detail before dropping a requested thread.
End with the single most useful next move.
