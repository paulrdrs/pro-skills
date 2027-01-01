---
name: reflect
description: "Look at the current conversation, or a subject you name, through three lenses and bring back perspectives you haven't considered. Reads only."
disable-model-invocation: true
---

# Reflect

I want the perspectives I haven't considered. Read and report only: edit no files, save no memory, and act on nothing. End every perspective as an open question or a move I can take or leave.

## 1. Gather the material

The **subject** is whatever I name after "reflect", such as a decision, a document, or a design. If I name nothing, the subject is this conversation.

- **If I name something inside this conversation**, such as an earlier decision, the material is the conversation, read with that subject in focus.
- **If I name something outside it**, such as a file or a doc, the material is that subject plus the parts of the conversation that bear on it.
- **If the subject is the conversation itself**, use what is in context. When the session is long or was compacted, read this conversation's transcript file if the environment exposes one. Read no other conversation's transcript.

Before you write the brief, run `/agent-writing` (in Codex, `$pro:agent-writing`). Then write a **brief** for the reviewers: the subject in one line, then the material as file paths or a digest. List only paths inside the working directory, and quote anything that lives outside it. A digest quotes the moments that matter word for word and says who said each one.

If a source is missing, use the rest of the material on the same subject and flag the gap.
Only stop here if it supports no perspective at all.

The step is done when a reviewer could work from the brief alone.

## 2. Run the three lenses

The lenses are **judgment**, **divergent**, and **tooling**, each a section of [`references/lenses.md`](references/lenses.md). Each reviewer gets [`references/reviewer.md`](references/reviewer.md) with its lens section and the brief filled in.

When the environment can spawn subagents, run the three reviewers in parallel, all in one message, so none sees another's output. Otherwise run each lens yourself in turn: finish one lens's list before reading the next lens, and leave earlier lists as they are.

If a reviewer can't finish, apply its lens yourself before reading the other lists. Say which
lenses you ran. The step is done when every lens has a list, which may be empty.

## 3. Synthesize

Work through every finding on all three lists.

- Check each finding's evidence against the source before you keep it. Drop a finding whose evidence doesn't hold, and tell me what the source shows instead.
- Merge findings that state the same perspective, and record which lenses raised it. Agreement across lenses raises my confidence. A finding only one lens raised needs stronger evidence to stay.
- Show me the **tensions**. When two lenses point in different directions, give me both readings and name the disagreement instead of picking a winner. A tension is often where the new angle is.
- Drop platitudes that would fit any subject ("test more"). Keep the principle behind a pinned detail, such as a SHA or a version number, rather than the detail.
- Drop what I already said or acted on in the conversation.
- Rank what remains by how much it would change what I do next.

The step is done when every finding is merged, kept, or dropped with a reason.

## 4. Present

Lead with the strongest perspective. For each perspective, give me:

- **Perspective:** one sentence.
- **Evidence:** the moment that surfaced it, quoted or cited, and the lenses that raised it.
- **Next:** an open question or a possible move.

Then list the tensions, each as its two readings and the question that would settle it. End with one line per dropped finding and its reason, so I can rescue one.

The step is done when every finding from step 3 appears exactly once, as a perspective, a tension, or a dropped line.
