---
name: why
description: "Trace the decision behind code, a guard, a flag or a number. Use for questions about its origin, trade-offs or whether the reason still holds. For a walkthrough of how code runs, answer directly."
---

# Why

I want the reason behind a decision and the evidence for it. Read and report only. Leave the code,
tickets, docs and chats untouched.

Start with the exact behaviour and check the premise against the current code. Trace the decision back
through history. Blame may point to a rename or a formatting change. Follow the earlier symbol or path
until you find when the behaviour changed. Look for the full commit message, tests and linked discussion.

Check the original constraint against today's callers and runtime. A comment that explains a retry delay
when a lock existed doesn't establish that today's implementation still needs it. Removing the lock doesn't
prove a shorter delay is safe either.

If the record leaves a material gap or conflicts with the code, use the most promising available source.
If the incident link is private, look for the old symbol in local tests and design notes.
An inaccessible source can leave intent unknown even when you can verify today's behaviour.
Stop when the evidence answers the question or another search is unlikely to change the decision.
Respect any limits I put on sources.

## Give me the answer first

Keep it as short as the evidence allows. Cite the current code and the specific commits, PRs or other
records you checked. Distinguish the following where relevant.

- **Found.** The source directly states the reason. Quote the decisive wording if it matters.
- **Inferred.** Explain how the facts support the interpretation. If another explanation fits, say what
  would distinguish them.
- **Don't know.** Name the gap, what you checked and any missing access that affects the answer.

If I'm considering a change, end with what to preserve, what appears safe to change and the risk that
remains. Keep the original intent separate from your recommendation.
