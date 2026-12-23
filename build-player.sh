#!/bin/bash
# Fetches the presentation player: LibreOffice's slide engine as a small program without a window (@deepseek-ai/libreoffice-kit,
# MPL 2.0), and for Windows Microsoft's C++ runtime that it needs. Usage: ./build-player.sh <win64|mac-arm64|mac-x64>
# Needs curl, tar and unzip. The result is .electron-cache/player-<target>/; it is downloaded once and reused.
set -euo pipefail
T="$1"; cd "$(dirname "$0")"; V=0.2.4; REV=1; C=.electron-cache; OUT="$C/player-$T"; mkdir -p "$C"
case "$T" in
  win64)     K=win32-x64;    SUM=c22b27fa1da58ae3b7027e6cb527a48b5c194fd665640bc89b37188753351801;;
  mac-arm64) K=darwin-arm64; SUM=6a56ca010fd72ad84cfbb2c34da7d47d82bf504b5272d9a4424738126d653918;;
  mac-x64)   K=darwin-x64;   SUM=c80cc80fb193a1ab3863d9323cffc139dce519c1b16753e4044b1c57b18beab9;;
  *) echo "target: win64, mac-arm64 or mac-x64"; exit 1;;
esac
[ "$(cat "$OUT/rev" 2>/dev/null)" = "$V-$REV" ] && { echo "✓ presentation player ready ($T)"; exit 0; }
sha(){ if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
get(){ # url, file, sum
  if [ ! -f "$2" ] || [ "$(sha "$2")" != "$3" ]; then curl -fL --retry 3 --progress-bar -o "$2.part" "$1"; [ "$(sha "$2.part")" = "$3" ] || { echo "The download of $2 doesn't match its checksum. Please run again."; rm -f "$2.part"; exit 1; }; mv "$2.part" "$2"; fi; }
echo "▸ Fetching the presentation player ($K, about 70 MB, only once)"
get "https://registry.npmjs.org/@deepseek-ai/libreoffice-kit-$K/-/libreoffice-kit-$K-$V.tgz" "$C/player-$K-$V.tgz" $SUM
rm -rf "$OUT" "$OUT.tmp"; mkdir -p "$OUT.tmp" "$OUT"; tar xzf "$C/player-$K-$V.tgz" -C "$OUT.tmp"
for d in bin program licenses sources; do mv "$OUT.tmp/package/$d" "$OUT/"; done; rm -rf "$OUT.tmp"
cat > "$OUT/ABOUT.txt" <<TXT
StageWall plays PowerPoint files with this program: LibreOffice's presentation engine (LibreOffice 26.8), prebuilt by DeepSeek as
@deepseek-ai/libreoffice-kit $V. It is used unchanged, under the Mozilla Public License 2.0; see licenses/. Its source code:
https://github.com/deepseek-ai/dsh-libreoffice-kit and https://github.com/LibreOffice/core, with the changes in sources/.
TXT
if [ "$T" = win64 ]; then # Microsoft Visual C++ 2015-2022 runtime files, which may be shipped with a program that needs them
  W="$C/msvc_runtime-14.51.36231.whl"
  get "https://files.pythonhosted.org/packages/57/99/0571bb13baed5596b7b941254a51ed1bb70fa81e6f8d2bac25b104a84aa3/msvc_runtime-14.51.36231-cp314-cp314-win_amd64.whl" "$W" 55a017355394fa78f87dbab6967cf2131398671ca0a77f8c97dadfc6c6f3de38
  for f in msvcp140 msvcp140_1 msvcp140_2 msvcp140_atomic_wait vcruntime140 vcruntime140_1 concrt140; do unzip -qjo "$W" "*/$f.dll" -d "$OUT/bin"; done
fi
echo "$V-$REV" > "$OUT/rev"; echo "✓ presentation player ready ($T)"
