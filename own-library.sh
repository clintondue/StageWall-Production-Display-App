#!/bin/bash
# Takes FFmpeg out of Electron: StageWall's own WAV reader (chromium/native/swwave.c) goes in its place, under the file name that Electron looks for.
# Stops the build if anything of FFmpeg is left. build.sh and build-windows.sh call this, before signing.
#   ./own-library.sh mac-arm64|mac-x64|win <the app> <its licences of Chromium> <version of Electron>
set -euo pipefail
KIND="$1"; APP="$2"; LICENCES="$3"; SRC="$(cd "$(dirname "$0")" && pwd)/chromium/native/swwave.c"; export LC_ALL=C
fail(){ echo "  ✗ $*" >&2; [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=FFmpeg::$*"; exit 1; }
# (another Electron can ask for other calls, or look for a number somewhere else)
[ -f "$LICENCES" ] || fail "$LICENCES isn't there"
grep -q "made for Electron $4\b" "$SRC" || fail "chromium/native/swwave.c was made for another Electron than $4. Run tests/app/swwave.test.js with the new one, then write its number there"
MACLIB="$APP/Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib"
case "$KIND" in
  mac-arm64) LIB="$MACLIB"; CC=(clang -target arm64-apple-macos11 -dynamiclib -install_name @loader_path/libffmpeg.dylib);;
  mac-x64)   LIB="$MACLIB"; CC=(clang -target x86_64-apple-macos10.15 -dynamiclib -install_name @loader_path/libffmpeg.dylib);;
  win)       LIB="$APP/ffmpeg.dll"; CC=(x86_64-w64-mingw32-gcc -shared -static -s);;
  *) fail "what is $KIND?";;
esac
[ -f "$LIB" ] || fail "$LIB isn't there: has Electron changed?"
command -v "${CC[0]}" >/dev/null || fail "${CC[0]} is needed: $([ "$KIND" = win ] && echo "install mingw-w64" || echo "xcode-select --install")"
rm "$LIB"; "${CC[@]}" -O2 -fvisibility=hidden -o "$LIB" "$SRC"
perl -0pi -e 's{<div class="product">\r?\n<span class="title">ffmpeg</span>.*?</pre>\r?\n</div>\r?\n</div>\r?\n}{}s' "$LICENCES"
! grep -q 'class="title">ffmpeg<' "$LICENCES" || fail "FFmpeg is still in the licences"
# texts that are in every build of FFmpeg's library, and in nothing else
LEFT="$(grep -rlaE 'buggy lavc|Lavf[0-9]' "$APP" || true)"; [ -z "$LEFT" ] || fail "FFmpeg is still in: $LEFT"
echo "  ✓ no FFmpeg in $(basename "$APP")"
