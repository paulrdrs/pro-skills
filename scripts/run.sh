#!/bin/sh
# Run installed helpers from the plugin, keeping the caller's working directory.
set -eu
case "$0" in */*) root=${0%/*}/.. ;; *) root=.. ;; esac
case "${1:-}" in
  guard)      script=hooks/guard.ts ;;
  done)       script=skills/done/done.ts ;;
  models)     script=skills/setup/models.ts ;;
  git)        script=skills/setup/git.ts ;;
  permissions) script=skills/setup/permissions.ts ;;
  permission-request) script=skills/setup/permissions.ts; set -- "$1" --hook ;;
  reviewer)   script=skills/review-loop/reviewer.ts ;;
  review)     script=skills/peer-review/review.ts ;;
  codex-update) script=skills/setup/codex-update.ts ;;
  codex-link) script=scripts/codex-link.ts ;;
  *) echo "Unknown pro helper: ${1:-}" >&2; exit 2 ;;
esac
shift

# GUI clients may start with a minimal PATH. Ignore the project's Bun preloads and .env.
PATH="$PATH:${BUN_INSTALL:-$HOME/.bun}/bin"
if command -v bun >/dev/null 2>&1; then
  exec bun --config=/dev/null --no-env-file "$root/$script" "$@"
fi

# Older Node versions can leave import.meta.main undefined and silently skip the guard.
PATH="$PATH:/opt/homebrew/bin"
if command -v node >/dev/null 2>&1; then
  version=$(node --version)
  version=${version#v}
  major=${version%%.*}
  rest=${version#*.}
  minor=${rest%%.*}
  if [ "$major" -gt 24 ] || { [ "$major" -eq 24 ] && [ "$minor" -ge 3 ]; } ||
     { [ "$major" -eq 22 ] && [ "$minor" -ge 18 ]; }; then
    exec node "$root/$script" "$@"
  fi
fi
if command -v bun >/dev/null 2>&1; then
  exec bun --config=/dev/null --no-env-file "$root/$script" "$@"
fi

echo "Pro Skills needs Bun or Node.js (22.18+ on 22.x, or 24.3+). Check the client's PATH." >&2
exit 2
