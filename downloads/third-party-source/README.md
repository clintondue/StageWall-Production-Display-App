# Source code of the media converter

StageWall Production includes a separate program, FFmpeg, to convert media. These are the source archives it is built from:

| Archive | Project | Licence |
|---|---|---|
| `ffmpeg-7.1.1.tar.gz` | [FFmpeg](https://ffmpeg.org) 7.1.1 | GNU LGPL 2.1 or later: [LICENSE-FFmpeg-LGPL-2.1.txt](LICENSE-FFmpeg-LGPL-2.1.txt) |
| `snappy-1.2.1.tar.gz` | [snappy](https://github.com/google/snappy) 1.2.1 | BSD: [LICENSE-snappy.txt](LICENSE-snappy.txt) |
| `dav1d-1.5.0.tar.gz` | [dav1d](https://code.videolan.org/videolan/dav1d) 1.5.0 | BSD: [LICENSE-dav1d.txt](LICENSE-dav1d.txt) |
| `zlib-1.3.1.tar.gz` | [zlib](https://zlib.net) 1.3.1, in the Windows version | zlib: [LICENSE-zlib.txt](LICENSE-zlib.txt) |

The archives are unchanged. StageWall's changes to FFmpeg and the script that builds the program are in [`converter-source`](../converter-source); the changes are under the LGPL 2.1 or later too. No GPL or non-free parts of FFmpeg are switched on.

To build it yourself, run `./build-ffmpeg.sh` with `win64`, `mac-arm64` or `mac-x64` in `converter-source`. The script names the tools it needs and downloads the same archives. You may change FFmpeg and put your own build in place of the one in the app's `bin` folder.

FFmpeg, snappy, dav1d and zlib belong to their authors, not to StageWall.
