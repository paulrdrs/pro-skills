#!/usr/bin/env bash
set -euo pipefail

git init -q -b main .
mkdir -p skills/handoff
cat > skills/handoff/SKILL.md <<'FILE'
---
name: handoff
description: "Draft an engineering handoff from the day's PRs."
---

Summarize each change in one line and link to its PR. Call merged changes live.
FILE
