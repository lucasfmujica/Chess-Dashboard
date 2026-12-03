#!/bin/bash
# Claude Code PreToolUse hook. The logic lives in protect-files.mjs (Node, which the repo
# already needs) so there is no jq dependency. Exits 2 (blocks) if Node is missing:
# a guardrail that switches itself off protects nothing.
# Basado en https://code.claude.com/docs/en/hooks-guide ("Block edits to protected files").
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  echo "Bloqueado por .claude/hooks/protect-files.sh: no encuentro node, que el hook necesita. Instalalo o avisale a Lucas." >&2
  exit 2
fi
exec node "$dir/protect-files.mjs"
