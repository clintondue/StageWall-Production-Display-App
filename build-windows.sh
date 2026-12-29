#!/bin/bash
# Builds the Windows (64-bit) version. Runs on a Mac or Linux; needs curl, unzip, zip and Node.js.
#   ./build-windows.sh                →  build-windows/StageWall Production Setup.exe, which installs both apps, and
#                                        StageWall Display Setup.exe, which installs only Display (+ a portable .zip of each)
#   ROLE=display ./build-windows.sh   →  only build-windows/StageWall Display Setup.exe (+ portable .zip)
# The Setup.exe needs NSIS (makensis): on a Mac  brew install makensis ; on Linux  apt install nsis.
# Without it you still get the portable zip.
# WIN_SIGN=real (your certificate) or WIN_SIGN=test (a throwaway one) signs everything: see SIGNING.md and sign-windows.sh.
set -euo pipefail
cd "$(dirname "$0")"
ROLE="${ROLE:-production}"
if [ "$ROLE" = display ]; then NAME="StageWall Display"; PKGJSON="chromium/package.display.json"; NSIFLAG="-DDISPLAY"
else NAME="StageWall Production"; PKGJSON="chromium/package.json"; NSIFLAG="-DDISPLAYSETUP=$(pwd)/build-windows/StageWall Display Setup.exe"; fi
export WIN_SIGN="${WIN_SIGN:-}" WIN_SIGNED="$(pwd)/build-windows/.signed" # (files that are in both apps are signed once)
[ -z "$WIN_SIGN" ] || NSIFLAG2="-DSIGNER=$(pwd)/sign-windows.sh"
signed(){ [ -z "$WIN_SIGN" ] || ./sign-windows.sh "$@"; }
if [ -z "${NESTED:-}" ]; then rm -rf "$WIN_SIGNED"; fi
# StageWall Production's Setup.exe installs StageWall Display too, so that one is built first
if [ "$ROLE" != display ]; then ROLE=display NESTED=1 "./$(basename "$0")"; echo; fi
node tests/csp.js
VERSION="$(grep -m1 '"version"' "$PKGJSON" | sed -E 's/.*"([0-9.]+)".*/\1/')"
EV="45.8.2"; ESHA="995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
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
# StageWall's own icon and file details on the program (needs Node.js; the tool is downloaded once)
if [ ! -f "$CACHE/resedit/node_modules/resedit/package.json" ]; then
  mkdir -p "$CACHE/resedit"; npm install --silent --no-audit --no-fund --ignore-scripts --prefix "$CACHE/resedit" resedit@2.0.3
fi
RESEDIT="$(pwd)/$CACHE/resedit" node installer/windows/brand.js "$DIR/$NAME.exe" installer/windows/StageWall.ico "$NAME" "$VERSION"
rm -f "$DIR/resources/default_app.asar"
mkdir -p "$DIR/resources/app"
cp chromium/main.js chromium/preload.js chromium/net.js chromium/pair.js chromium/transfer.js chromium/remote.js chromium/project.js chromium/hz.js chromium/build.js chromium/control.js chromium/gpu.js chromium/convert.js chromium/own.js chromium/readers.js chromium/mpeg.js chromium/mp2.js chromium/ac3.js chromium/ac3vq.js chromium/alac.js chromium/conv.wasm chromium/slides.js chromium/deck.js chromium/player.js chromium/deckvideo.js chromium/ndi.js chromium/phone.js chromium/crashlog.js chromium/update.js chromium/licences.js downloads/THIRD-PARTY.md chromium/tray.png chromium/tray@2x.png chromium/trayTemplate.png chromium/trayTemplate@2x.png "$DIR/resources/app/"
cp "$PKGJSON" "$DIR/resources/app/package.json"
cp -R LEDVisualizer/Web "$DIR/resources/app/web"
[ "$ROLE" = display ] || cp -R chromium/demo "$DIR/resources/app/demo" # the demo show
# the NDI receiver: uses the NDI runtime installed on the PC, brings none
mkdir -p "$DIR/resources/app/bin"
if command -v x86_64-w64-mingw32-gcc >/dev/null; then x86_64-w64-mingw32-gcc -O3 -static -s -o "$DIR/resources/app/bin/swndi.exe" chromium/native/swndi.c -lws2_32
  # Spout: pictures from and to other programs on this PC
  x86_64-w64-mingw32-gcc -O3 -static -s -o "$DIR/resources/app/bin/swshare.exe" chromium/native/swshare.c -ld3d11 -ldxgi -lws2_32 -lwinmm
  x86_64-w64-mingw32-gcc -O2 -static -s -o "$DIR/resources/app/bin/swmedia.exe" chromium/native/swmedia.c -lmfreadwrite -lmfplat -lmfuuid -lole32 -lshell32
else echo "  (no mingw-w64: this build can't receive NDI and Spout, or read old Windows Media)"; fi
# the media converter (StageWall Display uses it for videos inside presentations)
./build-ffmpeg.sh win64; mkdir -p "$DIR/resources/app/bin"; cp .ffmpeg/win64/ffmpeg.exe .ffmpeg/win64/ffmpeg-LICENSE.txt "$DIR/resources/app/bin/"

# the presentation player. StageWall Production's setup also installs Display, and uses the copy in there
player(){ ./build-player.sh win64; rm -rf "$DIR/resources/player"; cp -R .electron-cache/player-win64 "$DIR/resources/player"; }
if [ "$ROLE" = display ]; then player; fi

signed sign "$DIR"; signed verify "$DIR"

if command -v makensis >/dev/null; then
  echo "▸ Making the installer"
  makensis -V2 -DNAME="$NAME" -DVERSION="$VERSION" -DSRC="$(pwd)/$DIR" -DOUTFILE="$(pwd)/$OUT/$NAME Setup.exe" "$NSIFLAG" ${NSIFLAG2:+"$NSIFLAG2"} installer/windows/setup.nsi
  signed sign "$OUT/$NAME Setup.exe"; signed verify "$OUT/$NAME Setup.exe"
  echo "✓ $OUT/$NAME Setup.exe"
else
  echo "  (no makensis: skipping Setup.exe; install NSIS to get it)"
fi

echo "▸ Packing the portable zip"
if [ "$ROLE" != display ]; then player; signed sign "$DIR"; signed verify "$DIR"; fi
WARN="Windows may say it protected your PC, because the app isn't signed: click \"More info\", then \"Run anyway\"."
[ "$WIN_SIGN" != real ] || WARN="Windows may still ask about a new app: click \"More info\" and check the publisher before you choose \"Run anyway\"."
cat > "$DIR/READ ME FIRST.txt" <<TXT
$NAME for Windows (portable)

Keep this folder together and double-click "$NAME.exe".
$WARN
When Windows Firewall asks, allow $NAME on Private networks.
TXT
( cd "$OUT" && rm -f "$NAME for Windows (portable).zip" && zip -qry "$NAME for Windows (portable).zip" "$NAME" )
rm -rf "$DIR"; [ -n "${NESTED:-}" ] || rm -rf "$WIN_SIGNED"
echo "✓ $OUT/$NAME for Windows (portable).zip"
