#!/bin/bash
# Double-click this file to build StageWall Production on the Chromium engine.
# Use it if the 3D view doesn't start in the normal app (WebKit's WebGL not working).
cd "$(dirname "$0")" || exit 1
clear
echo "StageWall Production (Chromium engine): building the installers"
echo "============================================================"
if ENGINE=chromium ./build.sh; then
  echo; echo "The installers are in the 'build' folder, which is opening now."
  open build
else
  echo; echo "The build stopped with an error (shown above)."
fi
echo; read -n 1 -s -r -p "Press any key to close."
