#!/usr/bin/env bash
set -euo pipefail

git init -q -b main .
git config user.name "Sam Example"
git config user.email sam@example.com
git config commit.gpgsign false
echo 'export const sync = { lockSeconds: 30, retrySeconds: 45 }' > sync.js
git add sync.js
git commit -qm "fix: wait 45s before retrying sync so the 30s lock expires even with 15s clock skew"
echo 'export const sync = { retryAfter: 45 }' > sync.js
git commit -qam "refactor: use conditional writes instead of locks and rename retrySeconds"
