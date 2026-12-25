#!/bin/bash
# Double-click this file in Finder to build the StageWall Production installers.
cd "$(dirname "$0")" || exit 1
clear
echo "StageWall Production: building the installers"
echo "==========================================="
if ./build.sh; then
  echo; echo "The installers are in the 'build' folder, which is opening now."
  open build
else
  echo; echo "The build stopped with an error (shown above)."
fi
echo; read -n 1 -s -r -p "Press any key to close."
