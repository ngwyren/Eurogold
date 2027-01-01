#!/bin/bash
# snap.sh in.html out.png W H [scale]
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --allow-file-access-from-files --user-data-dir=/private/tmp/claude-501/s/628622234509/scratchpad/chrome --force-device-scale-factor=${5:-1} --window-size=$3,$4 --screenshot="$2" "file://$PWD/$1" >/dev/null 2>&1
