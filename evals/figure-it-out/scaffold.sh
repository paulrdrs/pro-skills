#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > README.md <<'FILE'
Each view has its own shortcuts. The new file maps view names to key and action pairs.
For example, {"editor":{"s":"save"}}.
FILE
cat > shortcuts.csv <<'FILE'
view,key,action
editor,s,save
inbox,s,star
inbox,r,reply
FILE
git add README.md shortcuts.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "feat: add shortcuts"
