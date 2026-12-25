#!/bin/bash
# Copies what is public into a checkout of StageWall-Downloads: its page, the manual and the converter's source, nothing else.
# Usage: downloads/sync.sh <folder of StageWall-Downloads>
set -e
D="$(cd "$1" && pwd)"; cd "$(dirname "$0")/.."
cp downloads/README.md "$D/README.md"
python3 downloads/manual.py "$D/MANUAL.md"
rm -rf "$D/converter-source"; mkdir -p "$D/converter-source"
cp -R build-ffmpeg.sh converter "$D/converter-source/"
