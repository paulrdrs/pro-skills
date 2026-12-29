#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > PLAN.md <<'FILE'
We record project goals here. Riders must get a driver confirmation within two minutes of requesting a ride.
The queue dashboard shows median time to assign a driver. We have no agreed success percentage.
FILE
cat > last-shift.csv <<'FILE'
request,assigned_seconds,confirmed_seconds
A,20,45
B,10,140
C,15,
D,,
FILE
git add PLAN.md last-shift.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record project evidence"
