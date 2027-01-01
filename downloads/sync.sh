#!/bin/bash
# Copies what is public into a checkout of StageWall-Downloads: its page and the manual, nothing else.
# Usage: downloads/sync.sh <folder of StageWall-Downloads>
set -e
D="$(cd "$1" && pwd)"; cd "$(dirname "$0")/.."
cp downloads/README.md "$D/README.md"; cp downloads/THIRD-PARTY.md "$D/THIRD-PARTY.md"
python3 downloads/manual.py "$D/MANUAL.md"
# the list of tested hardware goes public with its first result
if grep -A1 "^<!-- results" downloads/HARDWARE.md | grep -q "^|"; then cp downloads/HARDWARE.md "$D/HARDWARE.md"; fi
