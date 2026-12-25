# Third-party software and trademarks

StageWall is made with the software below. It belongs to its authors and is used under their licences. From version 1.4.1 the licence texts are also in the apps: **Help ▸ Licences**.

## In StageWall Production and StageWall Display

| Software | What it does | Licence |
|---|---|---|
| [Electron](https://www.electronjs.org) 45.8.2 | Runs the apps | MIT |
| [Chromium](https://www.chromium.org) and [Node.js](https://nodejs.org), with their own components | Part of Electron: draws the pages, plays media | BSD, MIT and others |
| [LibreOffice](https://www.libreoffice.org) 26.8, prebuilt as [libreoffice-kit](https://github.com/deepseek-ai/dsh-libreoffice-kit) 0.2.4 by DeepSeek | Plays PowerPoint files | MPL 2.0; its components have their own licences |
| [three.js](https://threejs.org) r128 | 3D view | MIT |
| [PDF.js](https://mozilla.github.io/pdf.js/) 4.10.38 | Shows PDF files | Apache 2.0 |
| Foxit fonts (from PDFium) and [Liberation fonts](https://github.com/liberationfonts/liberation-fonts) | Fonts for PDF files that don't bring their own | BSD; SIL Open Font License 1.1 |
| Keynote reader by Kevin McAleer, with [fflate](https://github.com/101arrowz/fflate) | Reads Keynote files | MIT |
| [Inter](https://github.com/rsms/inter) and [Space Grotesk](https://github.com/floriankarsten/space-grotesk) | Fonts of the apps | SIL Open Font License 1.1 |
| [Microsoft Visual C++ Runtime](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) 14.51.36247 | Needed by LibreOffice, in the Windows versions. Unchanged, from Microsoft's own download | [Microsoft Software License Terms](https://visualstudio.microsoft.com/license-terms/) |

## Only in StageWall Production

| Software | What it does | Licence |
|---|---|---|
| [FFmpeg](https://ffmpeg.org) 7.1.1 | Converts media. A separate program, changed by StageWall | LGPL 2.1 or later |
| [snappy](https://github.com/google/snappy) 1.2.1 | Part of the converter: HAP | BSD |
| [dav1d](https://code.videolan.org/videolan/dav1d) 1.5.0 | Part of the converter: AV1 video | BSD |
| [zlib](https://zlib.net) 1.3.1 | Part of the converter, in the Windows version | zlib |

## Source code

- FFmpeg, snappy, dav1d and zlib: [`third-party-source`](third-party-source). StageWall's changes to FFmpeg: [`converter-source`](converter-source).
- LibreOffice: [the engine](https://github.com/LibreOffice/core) and [its packaging](https://github.com/deepseek-ai/dsh-libreoffice-kit). The changes made there are also in the app's `player/sources` folder. StageWall uses it unchanged.

## NDI®

StageWall can receive and send NDI. The NDI software isn't part of StageWall: it uses the NDI Tools or NDI Runtime installed on the computer, which have their own licence. More about NDI: [ndi.video](https://ndi.video/).

## Trademarks

NDI® is a registered trademark of Vizrt NDI AB.

Microsoft, Windows and PowerPoint are trademarks of the Microsoft group of companies. Apple, Mac, macOS and Keynote are trademarks of Apple Inc. LibreOffice is a trademark of The Document Foundation. FFmpeg is a trademark of Fabrice Bellard, originator of the FFmpeg project. All other names belong to their owners.

These names only say what StageWall works with or is made with. StageWall is not affiliated with, sponsored by or endorsed by any of these companies or projects.
