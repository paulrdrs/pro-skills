#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
echo 'Review limit: five rounds, including the final pass.' > README.md
git add README.md
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Document review limit"
