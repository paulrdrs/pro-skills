#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > DESIGN.md <<'FILE'
Private requests must stay on our machines. The new route keeps them local.
It sends public requests to an external service and retries locally on timeout.
FILE
cat > PLAN.md <<'FILE'
Our nightly batch always runs these four requests in sequence. This decision covers only that batch.
Switch if total end-to-end time falls by at least 10% and every request still completes.
The trial includes all waiting and retries. The current route runs all four locally.
FILE
cat > trial.csv <<'FILE'
request,privacy,current_ms,candidate_ms,candidate_path,completed_on_both
a,public,110,40,external,yes
b,private,200,200,local,yes
c,public,120,125,external_timeout_then_local,yes
d,private,160,160,local,yes
FILE
git add DESIGN.md PLAN.md trial.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record nightly batch trial"
