# StageWall downloads

Installers for **StageWall Production** and **StageWall Display**, for Mac and Windows.

**[Download the latest version](https://github.com/clintondue/StageWall-Downloads/releases/latest)** · **[Read the manual](MANUAL.md)**

| Computer | Mac | Windows |
|---|---|---|
| Control computer | `StageWall-Production-…-AppleSilicon.pkg` or `-Intel.pkg` | `StageWall.Production.Setup.exe` |
| Display computers | `StageWall-Display-…-AppleSilicon.pkg` or `-Intel.pkg` | `StageWall.Display.Setup.exe` |

- The StageWall Production installer also installs StageWall Display.
- Choose **AppleSilicon** for a Mac with an M1 or later chip, and **Intel** for an Intel Mac.
- Needs macOS 13 or later, or 64-bit Windows 10 or 11.
- Already installed? Choose **Help ▸ Check for Updates** in StageWall Production.

## StageWall Previz: the web version

**[Open StageWall Previz](https://clintondue.github.io/3D-LED-Visualizer-web/)** in your browser. There is nothing to install and no account.

Use it to plan an LED stage in 3D, to work on a computer without StageWall Production, or to show a client the stage before the show.

- Build the stage from flat, curved, ribbon, column, floor and ceiling screens, and import OBJ models.
- Put pictures, videos, test patterns and layers on the screens, add sound, and play your scenarios.
- **Save** a show in Previz and **Open** it in StageWall Production. The other way round, choose **File ▸ Export for StageWall Previz…** in Production.
- Your shows and media stay on your computer: they aren't uploaded.

StageWall Previz is for design and preview. To play a show on LED screens, use StageWall Production and StageWall Display. Previz plays what your browser can play, such as MP4 (H.264), WebM, PNG and JPG, but not HAP.

## Contact

Questions, problems or legal notices: [clinton.due@gmail.com](mailto:clinton.due@gmail.com)

## Converter source

StageWall Production includes a separate program, [FFmpeg](https://ffmpeg.org) 7.1.1, to convert media. It is under the GNU LGPL 2.1 or later, and StageWall changed its HAP encoder.

- [`third-party-source`](third-party-source): the source code of FFmpeg and of the libraries built into it (snappy, dav1d and zlib), with their licences.
- [`converter-source`](converter-source): StageWall's changes and the build script, under the same licence as FFmpeg.

This doesn't apply to StageWall itself.

## Third-party software and trademarks

StageWall is made with other software too, such as Electron, LibreOffice, three.js and PDF.js: see the [full list](THIRD-PARTY.md). Versions after 1.4.0 also show it in the app: **Help ▸ Licences**.

NDI® is a registered trademark of Vizrt NDI AB ([ndi.video](https://ndi.video/)). Microsoft, Windows and PowerPoint are trademarks of the Microsoft group of companies. Apple, Mac and Keynote are trademarks of Apple Inc. All other names belong to their owners. StageWall is not affiliated with or endorsed by any of them.
