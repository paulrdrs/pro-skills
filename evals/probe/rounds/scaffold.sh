#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > README.md <<'FILE'
We want cheaper reviews. Every high-risk change still needs an independent final pass.
The cap includes that pass. At the cap we pause for a decision, even if a fix only needs verification.
FILE
cat > reviews.csv <<'FILE'
change,risk,round,credits,result
export,low,1,2,clean
search,low,1,3,fix
search,low,2,2,clean
billing,high,1,4,fix
billing,high,2,4,fix
billing,high,3,3,clean
billing,high,4,5,final caught duplicate charge
billing,high,5,4,verified fix
FILE
git add README.md reviews.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record review costs"
