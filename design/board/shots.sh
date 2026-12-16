#!/bin/bash
# Photographs the samples. Needs `npm run dev` running, and Chrome.
cd "$(dirname "$0")"
CHROME="${CHROME:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
shot() {
  "$CHROME" --headless=new --hide-scrollbars --user-data-dir="$(cygpath -w "${TMPDIR:-/tmp}/ludo-shots")" --force-device-scale-factor=2 --virtual-time-budget=9000 --window-size=500,844 \
    --screenshot="$(cygpath -w "$PWD/$1.png")" "http://localhost:5173/design/board/board.html?style=$2&tall=${3:-1}" 2>/dev/null
}
shot 1-classic classic
shot 2-royal royal
shot 3-festival festival
shot 4-glossy glossy
shot 5-classic-longer classic 1.25
shot 6-glossy-longer glossy 1.25
cd ../.. && node design/board/sheet.mjs
