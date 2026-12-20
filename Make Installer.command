#!/bin/bash
# Double-click this file in Finder to build the StageWall Production installers.
cd "$(dirname "$0")" || exit 1
clear
echo "StageWall Production: building the installers"
echo "==========================================="
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo
  echo "This needs Apple's free Command Line Tools. A window will now ask to install them."
  echo "When the install finishes, double-click 'Make Installer' again."
  xcode-select --install 2>/dev/null
  echo; read -n 1 -s -r -p "Press any key to close."; exit 1
fi
if ./build.sh; then
  echo
  echo "The installers are in the 'build' folder, which is opening now:"
  echo "  • the .pkg file walks you through installing"
  echo "  • the .dmg file is the drag-to-Applications version"
  open build
else
  echo; echo "The build stopped with an error (shown above)."
fi
echo; read -n 1 -s -r -p "Press any key to close."
