#!/bin/bash
# Double-click this file to build StageWall Display: the display-computer app for Macs that show
# outputs for a StageWall Production Director (like a WATCHOUT Runner).
cd "$(dirname "$0")" || exit 1
clear
echo "StageWall Display: building the installers"
echo "=========================================="
if ROLE=display ./build.sh; then
  echo; echo "The installers are in the 'build-display' folder, which is opening now."
  open build-display
else
  echo; echo "The build stopped with an error (shown above)."
fi
echo; read -n 1 -s -r -p "Press any key to close."
