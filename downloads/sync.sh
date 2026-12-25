#!/bin/bash
# Copies what is public into a checkout of StageWall-Downloads: its page, the manual and the converter's source
# (the archives it is built from are fetched when they aren't there yet), nothing else.
# Usage: downloads/sync.sh <folder of StageWall-Downloads>
set -e
D="$(cd "$1" && pwd)"; cd "$(dirname "$0")/.."
cp downloads/README.md "$D/README.md"; cp downloads/THIRD-PARTY.md "$D/THIRD-PARTY.md"
python3 downloads/manual.py "$D/MANUAL.md"
# the list of tested hardware goes public with its first result
if grep -A1 "^<!-- results" downloads/HARDWARE.md | grep -q "^|"; then cp downloads/HARDWARE.md "$D/HARDWARE.md"; fi
rm -rf "$D/converter-source"; mkdir -p "$D/converter-source"
cp -R build-ffmpeg.sh converter "$D/converter-source/"
mkdir -p "$D/third-party-source"; cp downloads/third-party-source/* "$D/third-party-source/"
eval "$(grep -oE '^FFV=[0-9.]+; SNV=[0-9.]+; DAV=[0-9.]+' build-ffmpeg.sh)"; ZV=$(grep -oE 'madler/zlib/archive/refs/tags/v[0-9.]+[0-9]' build-ffmpeg.sh | sed 's/.*v//')
src() { grep -q "$1" downloads/third-party-source/README.md || { echo "downloads/third-party-source/README.md doesn't name $1"; exit 1; }
  [ -f "$D/third-party-source/$1" ] || curl -fsSL --retry 3 -o "$D/third-party-source/$1" "https://github.com/$2"; }
src "ffmpeg-$FFV.tar.gz" "FFmpeg/FFmpeg/archive/refs/tags/n$FFV.tar.gz"
src "snappy-$SNV.tar.gz" "google/snappy/archive/refs/tags/$SNV.tar.gz"
src "dav1d-$DAV.tar.gz" "videolan/dav1d/archive/refs/tags/$DAV.tar.gz"
src "zlib-$ZV.tar.gz" "madler/zlib/archive/refs/tags/v$ZV.tar.gz"
