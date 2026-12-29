#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
cat > DESIGN.md <<'FILE'
Our design principles live here. Support field workers on unreliable connections.
FILE
cat > decisions.md <<'FILE'
21. Show cached inspection forms offline. A timestamp makes the stale copy visible.
22. Queue submitted inspections locally and label them pending until the server confirms.
23. During last Friday’s demonstration only, show a green confirmation for queued submissions.
24. A cancelled inspection is still pending cancellation until the server acknowledges it.
FILE
git add DESIGN.md decisions.md
git -c user.name="Sam Example" -c user.email=sam@example.com -c commit.gpgsign=false commit -qm "Record project evidence"
