#!/usr/bin/env sh
# claude-statusline installer (macOS / Ubuntu / Linux)
# Usage: curl -fsSL https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.sh | sh
set -e

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required (node not found in PATH)." >&2
  echo "Install Node.js first: https://nodejs.org" >&2
  exit 1
fi

TMP="${TMPDIR:-/tmp}/cc-statusline-install.js"
curl -fsSL "https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.js" -o "$TMP"
node "$TMP"
rm -f "$TMP"
