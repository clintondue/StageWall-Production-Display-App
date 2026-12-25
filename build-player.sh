#!/bin/bash
# Fetches the presentation player: LibreOffice's slide engine as a small program without a window (@deepseek-ai/libreoffice-kit,
# MPL 2.0), and for Windows Microsoft's C++ runtime that it needs, from Microsoft. Usage: ./build-player.sh <win64|mac-arm64|mac-x64>
# Needs curl and tar, and for win64 python3 and cabextract. The result is .electron-cache/player-<target>/; it is downloaded once and reused.
set -euo pipefail
T="$1"; cd "$(dirname "$0")"; V=0.2.4; REV=2; C=.electron-cache; OUT="$C/player-$T"; mkdir -p "$C"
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
if [ "$T" = win64 ]; then # Microsoft Visual C++ Redistributable 14.51.36247 (x64), from Microsoft's own server, checked. The player needs these
  # files of it beside it. For a new version: InstallerUrl and InstallerSha256 of Microsoft.VCRedist.2015+.x64 in github.com/microsoft/winget-pkgs
  command -v cabextract >/dev/null || { echo "cabextract is needed (brew install cabextract, or apt install cabextract)"; exit 1; }
  VCS=843068991DAAA1F73AD9F6239BCE4D0F6A07A51F18C37EA2A867E9BECA71295C; W="$C/VC_redist.x64-14.51.36247.exe"; X="$C/vcredist.tmp"
  get "https://download.visualstudio.microsoft.com/download/pr/ebdab8e5-1d7b-4d9f-a11b-cbb1720c3b12/$VCS/VC_redist.x64.exe" "$W" "$(echo $VCS | tr A-F a-f)"
  rm -rf "$X"; mkdir -p "$X"; cabextract -q -d "$X/0" "$W"
  n=0; for f in "$X"/0/*; do if [ "$(head -c4 "$f")" = MSCF ]; then n=$((n+1)); cabextract -q -d "$X/$n" "$f"; fi; done
  python3 - "$X" "$OUT/bin" msvcp140 msvcp140_1 msvcp140_2 msvcp140_atomic_wait vcruntime140 vcruntime140_1 concrt140 <<'PY'
import os, re, struct, sys
src, out, want = sys.argv[1], sys.argv[2], sys.argv[3:]
def machine(b):
    if b[:2] != b'MZ': return 0
    p = struct.unpack_from('<I', b, 60)[0]; return struct.unpack_from('<H', b, p + 4)[0] if b[p:p + 4] == b'PE\0\0' else 0
found = {}
for d, _, fs in os.walk(src): # the package has the files for ARM64 too
    for f in fs:
        m = re.match(r'(.+?)\.dll(_\w+)?$', f, re.I)
        if m and m[1].lower() in want:
            b = open(os.path.join(d, f), 'rb').read()
            if machine(b) == 0x8664: found[m[1].lower()] = b
missing = [w for w in want if w not in found]
if missing: sys.exit('Not in the Visual C++ Redistributable: ' + ', '.join(missing))
for n, b in found.items(): open(os.path.join(out, n + '.dll'), 'wb').write(b)
print('  %d Microsoft runtime files' % len(found))
PY
  rm -rf "$X"
  echo "The Microsoft Visual C++ Runtime files in bin (msvcp140*.dll, vcruntime140*.dll, concrt140.dll) are from Microsoft's Visual C++ Redistributable 14.51.36247, unchanged, under Microsoft's licence terms: https://visualstudio.microsoft.com/license-terms/" >> "$OUT/ABOUT.txt"
fi
echo "$V-$REV" > "$OUT/rev"; echo "✓ presentation player ready ($T)"
