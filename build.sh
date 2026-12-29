#!/bin/bash
# Builds StageWall Production and its two installers:
#
#   build/StageWall Production.app          the app itself
#   build/StageWall-Production-<ver>.dmg    disk image: drag the app to Applications
#   build/StageWall-Production-<ver>.pkg    installer: step-by-step, installs StageWall Production and
#                                           StageWall Display into /Applications
#
# It downloads Electron (about 100 MB, once). Apple's Command Line Tools (xcode-select --install) add the refresh-rate and NDI helpers.
#
# ROLE=display ./build.sh builds StageWall Display instead: the display-computer app, into build-display/, with its own name and
# bundle ID so it can sit next to Production.
#
# Optional, to hand the installer to other Macs without security warnings
# (needs a paid Apple Developer account; see SIGNING.md):
#   export DEV_ID_APP="Developer ID Application: Your Name (TEAMID)"
#   export DEV_ID_INSTALLER="Developer ID Installer: Your Name (TEAMID)"
#   export NOTARY_PROFILE="ledviz"   # made once with: xcrun notarytool store-credentials ledviz
# SIGN_TEST=1 tries the signing without an account
set -euo pipefail
cd "$(dirname "$0")"

ROLE="${ROLE:-production}"
NAME="StageWall Production"
BUNDLE_ID="com.clintondue.LEDVisualizer"
SRC="LEDVisualizer"
OUT="build"
INST="installer"
FILEBASE="StageWall-Production"
if [ "$ROLE" = display ]; then
  NAME="StageWall Display"; BUNDLE_ID="com.clintondue.StageWallDisplay"; OUT="build-display"; INST="installer/display"; FILEBASE="StageWall-Display"
fi
VERSION="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$SRC/Info.plist")"
FILE="$FILEBASE-$VERSION${FILE_SUFFIX:-}"   # FILE_SUFFIX: -Intel / -AppleSilicon when both are built
APP="$OUT/$NAME.app"
DMG="$OUT/$FILE.dmg"
PKG="$OUT/$FILE.pkg"
DEV_ID_APP="${DEV_ID_APP:-}"
DEV_ID_INSTALLER="${DEV_ID_INSTALLER:-}"
SIGN_TEST="${SIGN_TEST:-}"
if [ -n "$DEV_ID_APP" ] && [ -z "$DEV_ID_INSTALLER" ]; then echo "DEV_ID_INSTALLER is missing: the .pkg needs its own certificate (see SIGNING.md)"; exit 1; fi
ELECTRON_VERSION="45.8.2"

# macOS's disk image tool now and then says "Resource busy": try again a few times
again(){ local i; for i in 1 2 3 4 5; do "$@" && return 0; echo "  (trying again: $1 $2)" >&2; sleep $((i*4)); done; return 1; }
step(){ printf '\n\033[1;34m▸ %s\033[0m\n' "$1"; }

# StageWall Production's .pkg installs StageWall Display too, so that app is built first (for the same processor)
WITH=""
if [ "$ROLE" != display ]; then
  step "Building StageWall Display for the installer"
  ROLE=display APP_ONLY=1 "./$(basename "$0")"
  WITH="build-display/StageWall Display.app"
fi

rm -rf "$OUT"
mkdir -p "$OUT"
! command -v node >/dev/null || node tests/csp.js

# ---------------------------------------------------------------- app
build_app(){
  local ARCH SUM ZIP URL
  # ELECTRON_ARCH=x64 builds the Intel version (it also runs on Apple silicon, through Rosetta)
  case "${ELECTRON_ARCH:-$(uname -m)}" in
    arm64) ARCH=arm64; SUM=4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e;;
    *)     ARCH=x64;   SUM=5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f;;
  esac
  ZIP=".electron-cache/electron-v$ELECTRON_VERSION-darwin-$ARCH.zip"
  URL="https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/electron-v$ELECTRON_VERSION-darwin-$ARCH.zip"
  mkdir -p .electron-cache
  if [ ! -f "$ZIP" ] || [ "$(shasum -a 256 "$ZIP" | cut -d' ' -f1)" != "$SUM" ]; then
    step "Downloading the Chromium engine (Electron $ELECTRON_VERSION, $ARCH, about 100 MB, only once)"
    curl -fL --progress-bar -o "$ZIP.part" "$URL"
    if [ "$(shasum -a 256 "$ZIP.part" | cut -d' ' -f1)" != "$SUM" ]; then
      echo "The download is damaged (checksum mismatch). Please run again."; rm -f "$ZIP.part"; exit 1
    fi
    mv "$ZIP.part" "$ZIP"
  fi
  step "Assembling the app (Chromium engine)"
  ditto -x -k "$ZIP" "$OUT/electron"
  mv "$OUT/electron/Electron.app" "$APP"
  local RES="$APP/Contents/Resources" PL="$APP/Contents/Info.plist"
  cp "$OUT/electron/LICENSE" "$RES/electron-LICENSE.txt"; cp "$OUT/electron/LICENSES.chromium.html" "$RES/"; rm -rf "$OUT/electron" # (Help ▸ Licences)
  rm -f "$RES/default_app.asar"
  mkdir -p "$RES/app"
  cp chromium/main.js chromium/preload.js chromium/net.js chromium/pair.js chromium/transfer.js chromium/remote.js chromium/project.js chromium/hz.js chromium/build.js chromium/control.js chromium/gpu.js chromium/convert.js chromium/own.js chromium/readers.js chromium/mpeg.js chromium/mp2.js chromium/ac3.js chromium/ac3vq.js chromium/alac.js chromium/conv.wasm chromium/slides.js chromium/deck.js chromium/player.js chromium/deckvideo.js chromium/ndi.js chromium/phone.js chromium/crashlog.js chromium/update.js chromium/licences.js downloads/THIRD-PARTY.md chromium/tray.png chromium/tray@2x.png chromium/trayTemplate.png chromium/trayTemplate@2x.png "$RES/app/"
  if [ "$ROLE" = display ]; then cp chromium/package.display.json "$RES/app/package.json"; else cp chromium/package.json "$RES/app/package.json"; fi
  cp -R "$SRC/Web" "$RES/app/web"
  [ "$ROLE" = display ] || cp -R chromium/demo "$RES/app/demo" # the demo show
  # refresh-rate helper (CoreGraphics), for System refresh rate; skipped if Swift isn't installed
  mkdir -p "$RES/app/bin"
  if command -v swiftc >/dev/null 2>&1; then
    case "$ARCH" in arm64) ST=arm64-apple-macos11;; *) ST=x86_64-apple-macos10.15;; esac
    swiftc -O -target "$ST" -o "$RES/app/bin/swhz" chromium/native/swhz.swift || echo "  (the refresh-rate helper didn't build; System refresh rate can read rates but not change them)"
  else echo "  (Swift isn't installed: System refresh rate can read rates but not change them)"; fi
  # the NDI receiver: uses the NDI runtime installed on the Mac, brings none
  case "$ARCH" in arm64) NT=arm64-apple-macos11;; *) NT=x86_64-apple-macos10.15;; esac
  if command -v clang >/dev/null 2>&1; then clang -O3 -target "$NT" -o "$RES/app/bin/swndi" chromium/native/swndi.c || echo "  (the NDI receiver didn't build)"
    # Syphon: pictures from and to other programs on this Mac
    clang -O3 -fobjc-arc -target "$NT" -framework Foundation -framework IOSurface -o "$RES/app/bin/swshare" chromium/native/swshare.m || echo "  (Syphon didn't build)"
  else echo "  (no clang: this build can't receive NDI and Syphon)"; fi
  # the presentation player
  case "$ARCH" in arm64) FT=mac-arm64;; *) FT=mac-x64;; esac
  ./build-player.sh $FT; cp -R ".electron-cache/player-$FT" "$RES/player"
  # the media converter (StageWall Display uses it for videos inside presentations)
  ./build-ffmpeg.sh $FT; cp ".ffmpeg/$FT/ffmpeg" ".ffmpeg/$FT/ffmpeg-LICENSE.txt" "$RES/app/bin/"
  cp "$SRC/AppIcon.icns" "$RES/electron.icns"
  /usr/libexec/PlistBuddy -c "Set :CFBundleName $NAME" -c "Set :CFBundleIdentifier $BUNDLE_ID" \
    -c "Set :CFBundleShortVersionString $VERSION" -c "Set :CFBundleVersion $VERSION" "$PL"
  /usr/libexec/PlistBuddy -c "Delete :NSHumanReadableCopyright" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSHumanReadableCopyright string $(/usr/libexec/PlistBuddy -c 'Print NSHumanReadableCopyright' "$SRC/Info.plist")" "$PL"
  /usr/libexec/PlistBuddy -c "Delete :CFBundleDisplayName" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string $NAME" "$PL"
  # Director / display computers talk over the local network; macOS asks once, with this text
  /usr/libexec/PlistBuddy -c "Delete :NSLocalNetworkUsageDescription" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSLocalNetworkUsageDescription string $NAME finds and talks to its Director and display computers on your local network." "$PL"
  # screen capture (Remote control, live presentations): Chromium 142 and later ask for this text on macOS 14.2 and later
  /usr/libexec/PlistBuddy -c "Delete :NSAudioCaptureUsageDescription" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSAudioCaptureUsageDescription string $NAME captures a presentation or the screen of this Mac to show it." "$PL"
  # the Director can restart or shut down a display Mac (through System Events); macOS asks once
  # live inputs (capture cards, cameras) as screen content
  /usr/libexec/PlistBuddy -c "Delete :NSCameraUsageDescription" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSCameraUsageDescription string $NAME shows capture cards and cameras on LED screens, as a Live input." "$PL"
  # NDI sources announce themselves with Bonjour
  /usr/libexec/PlistBuddy -c "Delete :NSBonjourServices" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSBonjourServices array" -c "Add :NSBonjourServices:0 string _ndi._tcp" "$PL"
  # LTC timecode comes in as sound
  /usr/libexec/PlistBuddy -c "Delete :NSMicrophoneUsageDescription" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSMicrophoneUsageDescription string $NAME reads LTC timecode from an audio input." "$PL"
  /usr/libexec/PlistBuddy -c "Delete :NSAppleEventsUsageDescription" "$PL" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :NSAppleEventsUsageDescription string $NAME opens presentations with PowerPoint or Keynote, and restarts or shuts down this Mac when its Director asks." "$PL"
}

build_app
for K in NSLocalNetworkUsageDescription NSAudioCaptureUsageDescription NSCameraUsageDescription NSMicrophoneUsageDescription NSAppleEventsUsageDescription; do
  /usr/libexec/PlistBuddy -c "Print :$K" "$APP/Contents/Info.plist" >/dev/null || { echo "The text for $K is missing"; exit 1; }; done
xattr -cr "$APP" 2>/dev/null || true

step "Signing the app"
if [ -n "$DEV_ID_APP$SIGN_TEST" ]; then
  ./sign-mac.sh app "$APP"; ./sign-mac.sh notarize "$APP"; ./sign-mac.sh verify "$APP"
else
  for FF in "$APP/Contents/Resources/app/bin/swhz" "$APP/Contents/Resources/app/bin/swndi" "$APP/Contents/Resources/app/bin/swshare" "$APP/Contents/Resources/app/bin/ffmpeg" "$APP/Contents/Resources/player/bin/dsoffice"; do [ -f "$FF" ] && codesign --force --sign - "$FF"; done
  codesign --force --deep --sign - "$APP"
  echo "  signed ad-hoc (runs on this Mac; see README for other Macs)"
fi
codesign --verify --deep --strict "$APP"
if [ -n "${APP_ONLY:-}" ]; then exit 0; fi   # (only the app, for StageWall Production's installer)

# ---------------------------------------------------------------- .dmg
step "Making the disk image"
STAGE="$OUT/dmg-stage"; RW="$OUT/rw.dmg"
mkdir -p "$STAGE/.background"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
tiffutil -cathidpicheck "$INST/dmg-background.png" "$INST/dmg-background@2x.png" \
  -out "$STAGE/.background/background.tiff" >/dev/null 2>&1 \
  || cp "$INST/dmg-background.png" "$STAGE/.background/background.tiff"
cp "$SRC/AppIcon.icns" "$STAGE/.VolumeIcon.icns"

# a volume with this name may still be mounted from an earlier build
[ -d "/Volumes/$NAME" ] && hdiutil detach "/Volumes/$NAME" -force >/dev/null 2>&1 || true
again hdiutil create -quiet -srcfolder "$STAGE" -volname "$NAME" -fs HFS+ -format UDRW -ov "$RW"
MNT="$(again hdiutil attach -readwrite -noverify -noautoopen "$RW" | awk -F'\t' '/\/Volumes\//{print $NF; exit}')"
command -v SetFile >/dev/null 2>&1 && SetFile -a C "$MNT" || true

# Finder window layout: background, icon size and positions. If Finder can't be
# scripted (first run asks for permission, or a headless build machine), the
# disk image still works, just with a plain window.
cat > "$OUT/layout.applescript" <<APPLESCRIPT
tell application "Finder"
  tell disk "$(basename "$MNT")"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, 860, 542}
    set opts to the icon view options of container window
    set arrangement of opts to not arranged
    set icon size of opts to 128
    set text size of opts to 13
    set background picture of opts to file ".background:background.tiff"
    set position of item "$NAME.app" of container window to {165, 200}
    set position of item "Applications" of container window to {495, 200}
    close
    open
    update without registering applications
    delay 2
    close
  end tell
end tell
APPLESCRIPT
osascript "$OUT/layout.applescript" >/dev/null 2>&1 &
LAYOUT_PID=$!
for _ in $(seq 1 60); do kill -0 "$LAYOUT_PID" 2>/dev/null || break; sleep 1; done
if kill -0 "$LAYOUT_PID" 2>/dev/null; then kill "$LAYOUT_PID" 2>/dev/null || true; echo "  (window layout skipped)"
elif wait "$LAYOUT_PID"; then echo "  window layout applied"; else echo "  (window layout skipped: Finder couldn't be scripted)"; fi
rm -f "$OUT/layout.applescript"

chmod -Rf go-w "$MNT" 2>/dev/null || true
sync
hdiutil detach "$MNT" -quiet || again hdiutil detach "$MNT" -force -quiet # (busy for a moment, now and then)
again hdiutil convert "$RW" -quiet -format UDZO -imagekey zlib-level=9 -ov -o "$DMG"
rm -rf "$RW" "$STAGE"
if [ -n "$DEV_ID_APP$SIGN_TEST" ]; then ./sign-mac.sh dmg "$DMG"; ./sign-mac.sh notarize "$DMG"; ./sign-mac.sh verify "$DMG"; fi

# ---------------------------------------------------------------- .pkg
step "Making the installer package"
ROOT="$OUT/pkg-root"; mkdir -p "$ROOT"
cp -R "$APP" "$ROOT/"
[ -z "$WITH" ] || cp -R "$WITH" "$ROOT/"
pkgbuild --analyze --root "$ROOT" "$OUT/component.plist" >/dev/null
# always install into /Applications, even if a copy of the app exists somewhere else
plutil -replace 0.BundleIsRelocatable -bool NO "$OUT/component.plist"
[ -z "$WITH" ] || plutil -replace 1.BundleIsRelocatable -bool NO "$OUT/component.plist"
# and also over a newer copy: Help ▸ Go Back to a Previous Version (otherwise the installer leaves the newer app in place)
plutil -replace 0.BundleIsVersionChecked -bool NO "$OUT/component.plist"
[ -z "$WITH" ] || plutil -replace 1.BundleIsVersionChecked -bool NO "$OUT/component.plist"
pkgbuild --quiet --root "$ROOT" --component-plist "$OUT/component.plist" \
  --identifier "$BUNDLE_ID.pkg" --version "$VERSION" \
  --install-location /Applications "$OUT/component.pkg"
sed -e "s/__VERSION__/$VERSION/g" -e "s/__BUNDLE_ID__/$BUNDLE_ID/g" -e "s/StageWall Production/$NAME/g" \
  installer/distribution.xml > "$OUT/distribution.xml"
SIGN_PKG=(); [ -n "$DEV_ID_INSTALLER" ] && SIGN_PKG=(--sign "$DEV_ID_INSTALLER" --timestamp)
productbuild --quiet --distribution "$OUT/distribution.xml" --resources "$INST/resources" \
  --package-path "$OUT" ${SIGN_PKG[@]+"${SIGN_PKG[@]}"} "$PKG"
rm -rf "$ROOT" "$OUT/component.pkg" "$OUT/component.plist" "$OUT/distribution.xml"
if [ -n "$DEV_ID_APP$SIGN_TEST" ]; then ./sign-mac.sh notarize "$PKG"; ./sign-mac.sh verify "$PKG"; fi

# ---------------------------------------------------------------- done
step "Done"
ls -lh "$DMG" "$PKG" | awk '{print "  "$5"  "$NF}'
echo "  $APP"
