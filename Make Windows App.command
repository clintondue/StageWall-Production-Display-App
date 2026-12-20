#!/bin/bash
# Double-click on a Mac to build the Windows versions of StageWall Production and StageWall Display: build-windows/
cd "$(dirname "$0")" && ./build-windows.sh && ROLE=display ./build-windows.sh && open build-windows
echo; read -n 1 -s -r -p "Done. Press any key to close this window."
