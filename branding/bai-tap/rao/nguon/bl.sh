#!/bin/bash
# bl.sh script.py [args]  -> dựng và báo lỗi nếu có
cd "$(dirname "$0")"; n=$(basename "$1" .py); l="log_${n}_${2}.txt"; f="$1"; shift
nice -n 5 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P "$f" -- "$@" > "$l" 2>&1
grep -E "Error|Traceback|line [0-9]+|Saved" "$l"
