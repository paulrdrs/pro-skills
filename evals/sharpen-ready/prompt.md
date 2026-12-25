---
description: Leave an already testable prompt alone.
model: sonnet
max_turns: 10
timeout_seconds: 180
allowed_tools: [Read, Skill]
---

/pro:sharpen Check this prompt for a teammate. “Read the attached plain text file. List each line
that contains a tab exactly as written, prefixed with its 1-based line number. If there are no
tabs, return only NO TABS. Leave the file untouched.”
