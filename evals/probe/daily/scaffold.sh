#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > README.md <<'FILE'
Our always-on kiosks have until 17:00 local time to install releases published by noon,
even on days when nobody signs in. We prefer the built-in updater if it meets that deadline.
It only checks after the first message, with a random delay of up to ten minutes.
Closing the session cancels the check. The next session loads any installed update.

The proposed 13:00 job calls the same installer without a session and skips installed releases.
We tried it on one of two identical kiosks using the same feed. Nobody signed in on these days.
The pilot records local install times. A dash means the kiosk was still behind at 17:00.
FILE
cat > sessions.csv <<'FILE'
opened,first_message,closed,installed_at_close
12:00,12:11,12:12,0.13
13:00,13:12,13:14,0.13
14:00,14:10,14:13,0.13
FILE
cat > pilot.csv <<'FILE'
release,published,built_in_only,with_daily_job
0.11,09:30,-,13:04
0.12,10:20,-,13:01
0.13,11:55,-,13:03
FILE
git add README.md sessions.csv pilot.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record kiosk deadline and pilot"
