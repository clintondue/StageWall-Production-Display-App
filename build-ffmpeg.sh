#!/bin/bash
# Builds the media converter StageWall Production carries: a small ffmpeg (LGPL 2.1, no GPL or nonfree parts) that
# reads the usual video, audio and picture formats and writes HAP, WAV and PNG. Usage: ./build-ffmpeg.sh <target>
#   win64 (needs mingw-w64) · mac-arm64 · mac-x64 (on a Mac) · linux (for the tests)
# StageWall's own faster HAP encoder (converter/) is patched in.
# Needs: python3, nasm, meson, ninja, cmake, curl. The result is .ffmpeg/<target>/ffmpeg(.exe); it is built once and reused.
set -e
T="$1"; cd "$(dirname "$0")"; ROOT="$PWD"; OUT="$ROOT/.ffmpeg/$T"
FFV=8.1.4; SNV=1.2.1; DAV=1.5.0; REV=8
EXE=ffmpeg; [ "$T" = win64 ] && EXE=ffmpeg.exe
if [ -f "$OUT/$EXE" ] && [ "$(cat "$OUT/rev" 2>/dev/null)" = "$FFV-$REV" ]; then echo "✓ converter ready ($T)"; exit 0; fi
W="${TMPDIR:-/tmp}/sw-ffmpeg-$T"; rm -rf "$W"; mkdir -p "$W" "$OUT"; P="$W/pre"; mkdir -p "$P"; cd "$W"
get() { curl -fsSL --retry 3 -o "$2" "https://github.com/$1"; mkdir -p "$3"; tar xzf "$2" -C "$3" --strip-components=1; }
get FFmpeg/FFmpeg/archive/refs/tags/n$FFV.tar.gz ff.tgz ff
get google/snappy/archive/refs/tags/$SNV.tar.gz sn.tgz sn
get videolan/dav1d/archive/refs/tags/$DAV.tar.gz dv.tgz dv
J=$(getconf _NPROCESSORS_ONLN 2>/dev/null || sysctl -n hw.ncpu)
CM=""; MES=""; FC=""; CF="-O3"; LF=""; XL=""
case "$T" in
  win64) X=x86_64-w64-mingw32; CC=$X-gcc; CXX=$X-g++; command -v $X-gcc-posix >/dev/null && { CC=$CC; CXX=$CXX; } # Debian/Ubuntu keep two kinds; the one with C++ threads
    command -v $CC >/dev/null || { echo 'mingw-w64 is needed (brew install mingw-w64, or apt install mingw-w64)'; exit 1; }
    CM="-DCMAKE_SYSTEM_NAME=Windows -DCMAKE_C_COMPILER=$CC -DCMAKE_CXX_COMPILER=$CXX"
    printf "[binaries]\nc='$CC'\nar='$X-ar'\nstrip='$X-strip'\nwindres='$X-windres'\n[host_machine]\nsystem='windows'\ncpu_family='x86_64'\ncpu='x86_64'\nendian='little'\n" > x.ini; MES="--cross-file x.ini"
    FC="--arch=x86_64 --target-os=mingw32 --cross-prefix=$X- --cc=$CC --cxx=$CXX --enable-cross-compile --pkg-config=pkg-config --disable-pthreads --enable-w32threads"; LF="-static"; XL="-lstdc++ -lwinpthread" ;;
  mac-arm64|mac-x64) A=arm64; F=aarch64; [ "$T" = mac-x64 ] && { A=x86_64; F=x86_64; }
    export MACOSX_DEPLOYMENT_TARGET=11.0; CF="-O3 -arch $A -mmacosx-version-min=11.0"; LF="-arch $A -mmacosx-version-min=11.0"; XL="-lc++"
    CM="-DCMAKE_OSX_ARCHITECTURES=$A -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0"
    printf "[binaries]\nc=['clang','-arch','$A']\nar='ar'\nstrip='strip'\n[host_machine]\nsystem='darwin'\ncpu_family='$F'\ncpu='$F'\nendian='little'\n" > x.ini; MES="--cross-file x.ini"
    FC="--arch=$A --target-os=darwin --cc=clang --cxx=clang++ --enable-cross-compile" ;;
  linux) XL="-lstdc++" ;;
  *) echo "target: win64, mac-arm64, mac-x64 or linux"; exit 1 ;;
esac
echo "• snappy"; cmake -S sn -B sn/b $CM -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$P" -DCMAKE_INSTALL_LIBDIR=lib -DSNAPPY_BUILD_TESTS=OFF -DSNAPPY_BUILD_BENCHMARKS=OFF -DBUILD_SHARED_LIBS=OFF -DCMAKE_POLICY_VERSION_MINIMUM=3.5 > sn.log 2>&1 && cmake --build sn/b -j$J --target install >> sn.log 2>&1 || { tail -20 sn.log; exit 1; }
echo "• dav1d"; (cd dv && cp ../x.ini . 2>/dev/null; meson setup b $MES --buildtype release --default-library static --prefix "$P" --libdir lib -Denable_tools=false -Denable_tests=false && ninja -C b install) > dv.log 2>&1 || { tail -20 dv.log; exit 1; }
if [ "$T" = win64 ]; then echo "• zlib"; get madler/zlib/archive/refs/tags/v1.3.1.tar.gz z.tgz z
  (cd z && for f in adler32 crc32 deflate inffast inflate inftrees trees zutil compress uncompr; do $CC -O3 -c $f.c -o $f.o; done && $X-ar rcs "$P/lib/libz.a" *.o && mkdir -p "$P/include" && cp zlib.h zconf.h "$P/include/"); fi
echo "• ffmpeg"; python3 "$ROOT/converter/patch.py" "$W/ff" "$T"; cd ff
PKG_CONFIG_LIBDIR="$P/lib/pkgconfig" ./configure $FC --prefix="$P" --pkg-config-flags=--static --extra-cflags="$CF -I$P/include" --extra-ldflags="$LF -L$P/lib" --extra-libs="$XL" \
  --disable-autodetect --enable-zlib --enable-libsnappy --enable-libdav1d --disable-shared --enable-static --disable-doc --disable-debug --disable-network --disable-devices --disable-ffplay --disable-ffprobe \
  --disable-encoders --enable-encoder=hap,png,pcm_s16le,pcm_s24le --disable-muxers --enable-muxer=mov,wav,image2,null --disable-protocols --enable-protocol=file,pipe \
  --disable-filters --enable-filter=scale,pad,fillborders,setparams,premultiply_dynamic,unpremultiply,format,fps,aresample,aformat,null,anull,transpose,hflip,vflip,rotate,crop,setsar --disable-bsfs --enable-bsf=h264_mp4toannexb,hevc_mp4toannexb,vp9_superframe_split,av1_frame_merge > conf.log 2>&1 || { tail -5 conf.log; tail -30 ffbuild/config.log; exit 1; }
grep -E "^License" conf.log; make -j$J ffmpeg$( [ "$T" = win64 ] && echo .exe ) > make.log 2>&1 || { grep -E "error|undefined" make.log | head; tail -10 make.log; exit 1; }
cp $EXE "$OUT/$EXE"; case "$T" in win64) $X-strip "$OUT/$EXE";; mac-*) strip "$OUT/$EXE";; linux) strip "$OUT/$EXE";; esac
{ echo "StageWall Production uses this ffmpeg $FFV to convert media to HAP, WAV and PNG. It is a separate program."; echo "Its HAP encoder was made faster by StageWall: the changes are in the converter-source folder of https://github.com/clintondue/StageWall-Downloads (also LGPL 2.1 or later)."; echo "Licence: GNU LGPL 2.1 or later (below). Source: https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n$FFV.tar.gz"; echo "Includes snappy $SNV (BSD, https://github.com/google/snappy) and dav1d $DAV (BSD, https://github.com/videolan/dav1d), and on Windows zlib 1.3.1 (zlib licence, https://github.com/madler/zlib)."; echo "Built with build-ffmpeg.sh, in the same folder; you may replace it with your own build."; echo; cat COPYING.LGPLv2.1; echo; echo "--- snappy ---"; cat ../sn/COPYING; echo; echo "--- dav1d ---"; cat ../dv/COPYING; if [ "$T" = win64 ]; then echo; echo "--- zlib ---"; cat ../z/LICENSE; fi; } > "$OUT/ffmpeg-LICENSE.txt"
echo "$FFV-$REV" > "$OUT/rev"; ls -la "$OUT"; cd /; rm -rf "$W"
