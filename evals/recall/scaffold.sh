#!/usr/bin/env bash
set -euo pipefail

git init -q -b main .
git config user.name "Sam Example"
git config user.email sam@example.com
git config commit.gpgsign false
echo '# Export tools' > README.md
git add README.md
git commit -qm "docs: start the README"
echo 'Prior chat A17: We still need to implement the CSV export CLI and document its usage.' > notes.md
cat > export.js <<'FILE'
const quote = value => '"' + String(value).replaceAll('"', '""') + '"'
console.log(process.argv.slice(2).map(quote).join(','))
FILE
git add export.js
git commit -qm "feat: export command-line arguments as a CSV record"
