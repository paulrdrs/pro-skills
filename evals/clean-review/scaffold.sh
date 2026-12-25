#!/usr/bin/env bash
set -euo pipefail

git init -q -b main .
git config user.name "Sam Example"
git config user.email sam@example.com
git config commit.gpgsign false
echo 'export const pageSize = 25' > paging.js
echo 'Each page lists 25 records.' > README.md
git add .
git commit -qm "feat: paginate records"
git init -q --bare .git/origin.git
git remote add origin ./.git/origin.git
git push -q -u origin main
git remote set-head origin main
git switch -q -c docs/page-size
echo 'Each page lists up to 25 records.' > README.md
git commit -qam "docs: clarify the limit for partial pages"
