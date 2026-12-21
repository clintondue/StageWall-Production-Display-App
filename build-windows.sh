#!/bin/bash
# Builds the Windows (64-bit) version. Runs on a Mac or Linux; needs curl, unzip and zip.
#   ./build-windows.sh                →  build-windows/StageWall Production Setup.exe (+ portable .zip)
#   ROLE=display ./build-windows.sh   →  build-windows/StageWall Display Setup.exe   (+ portable .zip)
# The Setup.exe needs NSIS (makensis): on a Mac  brew install makensis ; on Linux  apt install nsis.
# Without it you still get the portable zip.
set -euo pipefail
cd "$(dirname "$0")"
ROLE="${ROLE:-production}"
if [ "$ROLE" = display ]; then NAME="StageWall Display"; PKGJSON="chromium/package.display.json"; NSIFLAG="-DDISPLAY"
else NAME="StageWall Production"; PKGJSON="chromium/package.json"; NSIFLAG=""; fi
VERSION="$(grep -m1 '"version"' "$PKGJSON" | sed -E 's/.*"([0-9.]+)".*/\1/')"
EV="33.2.1"; ESHA="c325a6d905c67107e166267813ea2151ae7fd316c0a88de0081db0b9851a9946"
CACHE=".electron-cache"; ZIP="$CACHE/electron-v$EV-win32-x64.zip"; OUT="build-windows"; DIR="$OUT/$NAME"
mkdir -p "$CACHE" "$OUT"
sha(){ if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
if [ ! -f "$ZIP" ] || [ "$(sha "$ZIP")" != "$ESHA" ]; then
  echo "▸ Downloading Electron $EV for Windows (about 110 MB, only once)…"
  curl -fL --progress-bar -o "$ZIP" "https://github.com/electron/electron/releases/download/v$EV/electron-v$EV-win32-x64.zip"
fi
[ "$(sha "$ZIP")" = "$ESHA" ] || { echo "The Electron download doesn't match its checksum. Delete $CACHE and try again."; exit 1; }

echo "▸ Assembling $NAME"
rm -rf "$DIR"; mkdir -p "$DIR"; unzip -q "$ZIP" -d "$DIR"
mv "$DIR/electron.exe" "$DIR/$NAME.exe"
rm -f "$DIR/resources/default_app.asar"
mkdir -p "$DIR/resources/app"
cp chromium/main.js chromium/preload.js chromium/net.js chromium/remote.js chromium/project.js chromium/hz.js chromium/tray.png chromium/tray@2x.png chromium/trayTemplate.png chromium/trayTemplate@2x.png "$DIR/resources/app/"
cp "$PKGJSON" "$DIR/resources/app/package.json"
cp -R LEDVisualizer/Web "$DIR/resources/app/web"
# Production converts videos for display computers (Optimize) with ffmpeg: a static ffmpeg 6.0
# (from the ffmpeg-static project), checked against its checksum
if [ "$ROLE" != display ]; then
  FSUM="450d66226c79405c724e821f291cab0911e934bfa9fa2231adcab587f3e07b50"; FGZ="$CACHE/ffmpeg-6.0-win32-x64.gz"
  if [ ! -f "$FGZ" ] || [ "$(sha "$FGZ")" != "$FSUM" ]; then
    echo "▸ Downloading the ffmpeg video converter for Windows (about 28 MB, only once)…"
    curl -fL --progress-bar -o "$FGZ" "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz"
  fi
  [ "$(sha "$FGZ")" = "$FSUM" ] || { echo "The ffmpeg download doesn't match its checksum. Delete $FGZ and try again."; exit 1; }
  mkdir -p "$DIR/resources/app/bin"; gunzip -c "$FGZ" > "$DIR/resources/app/bin/ffmpeg.exe"
fi

if command -v makensis >/dev/null; then
  echo "▸ Making the installer"
  makensis -V2 -DNAME="$NAME" -DVERSION="$VERSION" -DSRC="$(pwd)/$DIR" -DOUTFILE="$(pwd)/$OUT/$NAME Setup.exe" $NSIFLAG installer/windows/setup.nsi
  echo "✓ $OUT/$NAME Setup.exe"
else
  echo "  (no makensis: skipping Setup.exe; install NSIS to get it)"
fi

echo "▸ Packing the portable zip"
cat > "$DIR/READ ME FIRST.txt" <<TXT
$NAME for Windows (portable)

Keep this folder together and double-click "$NAME.exe".
Windows may say it protected your PC, because the app isn't signed: click "More info", then "Run anyway".
When Windows Firewall asks, allow $NAME on Private networks.
TXT
( cd "$OUT" && rm -f "$NAME for Windows (portable).zip" && zip -qry "$NAME for Windows (portable).zip" "$NAME" )
rm -rf "$DIR"
echo "✓ $OUT/$NAME for Windows (portable).zip"
