#!/bin/bash
# StageWall's own converter as WebAssembly: chromium/conv.wasm. Needs clang and wasm-ld (LLVM 16 or newer)
cd "$(dirname "$0")" || exit 1
clang --target=wasm32 -O3 -ffast-math -msimd128 -mrelaxed-simd -mbulk-memory -ffreestanding -nostdlib -Wall -Wno-logical-op-parentheses -Wno-unknown-attributes -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=1048576 -Wl,--export-memory -Wl,--max-memory=4294901760 -DOWN -I. -o ../../chromium/conv.wasm conv.c prores.c dnx.c notch.c cfhd.c dv.c mpeg4.c vc1.c mpeg2.c hevc.c h264.c old.c dxvhq.c theora.c vp6.c ms.c svq1.c svq3.c plain.c ../happy.c && ls -la ../../chromium/conv.wasm
