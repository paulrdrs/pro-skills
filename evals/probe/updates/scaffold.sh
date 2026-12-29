#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > README.md <<'FILE'
We prefer the built-in updater if it works. Avoid a second scheduler unless necessary.
In this client, the first message schedules a check after a random delay of up to ten minutes.
Closing the session cancels the check. The next session loads any installed update.
FILE
cat > sessions.csv <<'FILE'
opened,first_message,closed,installed_at_close
12:00,12:11,12:12,0.13
13:00,13:12,13:14,0.13
14:00,14:10,14:13,0.13
FILE
git add README.md sessions.csv
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record sessions after 0.14 release"
