#!/usr/bin/env bash
# Renders scripts/og-image.html to public/og.png (1200×630), the link-preview image.
# Needs Google Chrome. Run from the project root: bash scripts/make-og.sh
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PORT=4917
cp scripts/og-image.html public/_og.html
trap 'rm -f public/_og.html; kill $SERVER 2>/dev/null || true' EXIT
python3 -m http.server "$PORT" --directory public >/dev/null 2>&1 &
SERVER=$!
sleep 1
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --virtual-time-budget=8000 \
  --screenshot="$PWD/public/og.png" "http://localhost:$PORT/_og.html" >/dev/null 2>&1
echo "Wrote public/og.png"
