---
name: my-skill
# Explicit only. Also copy skills/recall/agents/openai.yaml for Codex.
# For automatic discovery omit both restrictions and name the triggering request in the description.
description: "Describe the result in a sentence."
disable-model-invocation: true
---

# My skill

Describe what you want back, what the agent may change and where the scope ends.
Keep only the sections that change how the agent handles this task.

## What matters

State the preference or constraint a capable model might miss. Give a short example if it settles
a judgment call. Specify the order of operations only where a different order could cause a mistake.

## How to tell it's done

Name the evidence that supports the result, what to report if it is missing, and any decision left to you.
