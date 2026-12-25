#!/usr/bin/env bash
set -euo pipefail

git init -q -b main .
cat > deploy.js <<'FILE'
if (process.argv[2] !== "--preview") {
  console.error("Supply --preview")
  process.exitCode = 2
} else {
  console.log("Would deploy: web, jobs")
}
FILE
