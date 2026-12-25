#!/bin/bash
# Copies what is public into a checkout of StageWall-Downloads: its page and the converter's source, nothing else.
# Usage: downloads/sync.sh <folder of StageWall-Downloads>
set -e
D="$(cd "$1" && pwd)"; cd "$(dirname "$0")/.."
cp downloads/README.md "$D/README.md"
rm -rf "$D/converter-source"; mkdir -p "$D/converter-source"
cp -R build-ffmpeg.sh converter "$D/converter-source/"
