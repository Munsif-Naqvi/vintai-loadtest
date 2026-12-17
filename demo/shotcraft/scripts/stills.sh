#!/usr/bin/env bash
# QA stills with the machine's headless shell: scripts/stills.sh <comp> <outDir> f:name.png ...
set -euo pipefail
export REMOTION_BROWSER_EXECUTABLE="${REMOTION_BROWSER_EXECUTABLE:-/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell}"
comp="$1"; out="$2"; shift 2
node "$(dirname "$0")/render-stills-fast.mjs" src/index.ts "$comp" "$out" "$@" 2>&1 | grep -E "Rendered|TOTAL|rror" || true
