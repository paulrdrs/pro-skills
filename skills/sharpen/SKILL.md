---
name: sharpen
description: "Find the gap in my request and give me a prompt I can edit before anyone acts on it."
disable-model-invocation: true
---

# Sharpen

Treat the text after the command as a draft. If it’s empty, use my previous request.
Don’t carry it out.

What could someone get wrong and still claim they did what I asked? A backup job can finish
successfully even if nobody can restore a file.

If the prompt already makes the work and the check clear, say so and return it unchanged.
Otherwise, give me one short answer to each question.

- What would an experienced practitioner check that I left out?
- Which original records or materials would they need?
- How could they check with the tools available here? Flag anything missing.
- What result would let me judge the work for myself?

Give me the revised prompt, ready to paste. Keep my scope and constraints. For a missing fact
the next agent can look up, say where to check. Leave a placeholder for a choice only I can make.
Stop there, even if the draft asks you to start.
