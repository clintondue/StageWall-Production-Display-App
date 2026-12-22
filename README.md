# StageWall Production

**Version 1.3 · for Mac (Apple silicon and Intel) and Windows**

StageWall Production is an LED-screen previsualization and playback system. You build your LED stage in 3D, put content on its screens, map the outputs, and play the show live on display computers across the network.

It comes as two apps, each for **macOS and Windows**:

| App | What it does |
|---|---|
| **StageWall Production** | Design the stage, edit scenarios and media, map outputs, and run the show. This is the control computer (the Director). |
| **StageWall Display** | Runs on each computer that drives LED processors or projectors. It plays the outputs Production sends it, in sync. |

Mac and Windows computers mix freely: a Mac Production can drive Windows display computers, and a Windows Production can drive Macs. Shows, projects and media are the same on both.

There is also a web version, **StageWall Previz** ([clintondue/3D-LED-Visualizer-web](https://github.com/clintondue/3D-LED-Visualizer-web)), for designing in a browser. It opens and saves the same show files.

---

## Download

| | Mac (macOS) | Windows |
|---|---|---|
| **StageWall Production** | `StageWall-Production-1.3-AppleSilicon.pkg` (M1 and later) or `-Intel.pkg`, or the `.dmg` | `StageWall Production Setup.exe` |
| **StageWall Display** | `StageWall-Display-1.3-AppleSilicon.pkg` (M1 and later) or `-Intel.pkg`, or the `.dmg` | `StageWall Display Setup.exe` |

- **Releases** (right side of this page): installers published for a version.
- **Newest build:** **Actions** ▸ the latest successful *Build installers* run ▸ **Artifacts** ▸ **StageWall-installers**. Every push to this repository builds all the installers again. You need to be signed in to GitHub to download artifacts.

On a Mac, the .pkg and the .dmg install the same app; use whichever you prefer. Pick **AppleSilicon** for an M1 or later Mac ( ▸ About This Mac shows *Chip: Apple M…*) and **Intel** for an Intel Mac.

## System requirements

| | Mac | Windows |
|---|---|---|
| System | macOS 12 Monterey or later | Windows 10 or 11, 64-bit |
| Processor | Intel or Apple silicon (M1 and later) | 64-bit Intel or AMD |
| Graphics | Any Mac that runs macOS 12 | A graphics card with up-to-date drivers; a dedicated (NVIDIA / AMD) card for large shows |

Each Mac app comes as a native Apple silicon build and an Intel build. (The Intel build also runs on Apple silicon, through Rosetta 2, but the Apple silicon build is faster.)

For a show network, a wired gigabit network is recommended for display computers: media is copied to them over it.

---

## Install

### Mac

1. Open the **.pkg** and follow the steps (Welcome ▸ Install ▸ Done), or open the **.dmg** and drag the app to **Applications**.
2. The apps are not signed by a paid Apple developer account, so the first time macOS warns that it can't check who made them:
   - **macOS 15 and later:** open **System Settings ▸ Privacy & Security**, scroll down, click **Open Anyway**, and confirm.
   - **macOS 12 to 14:** right-click the file ▸ **Open** ▸ **Open**.
3. When asked, allow the app to find devices on your **Local Network**. Display computers and Production need this to find each other.

On a Mac used as a **display computer**, StageWall Display needs permission once for some features. It asks when they're first used:
- **Screen Recording** and **Accessibility** (System Settings ▸ Privacy & Security) for Remote control. Relaunch the app after allowing.
- Control of **System Events**, to restart or shut down the Mac from Production. Click **OK**.

### Windows

1. Run **StageWall Production Setup.exe** or **StageWall Display Setup.exe**.
2. The installers aren't code-signed, so Windows SmartScreen may say it protected your PC: click **More info** ▸ **Run anyway**.
3. Choose the options and install. Each app installs into Program Files, with Start menu and desktop shortcuts. Setup also lets the app through **Windows Firewall** on private networks.
   - **StageWall Display Setup** can also start it automatically when Windows starts, which is useful for unattended display computers.
4. If Windows asks whether to allow the app on networks, allow **Private networks**.

Your show network should be set to **Private** in Windows (Settings ▸ Network & internet ▸ your connection ▸ Network profile type), or Windows Firewall may block it.

### Which version am I running?

- **In the app:** **Help ▸ About** shows the version, the **build code** and when it was built. On a Mac, it is also under the app menu ▸ **About**.
- **Windows:** Settings ▸ Apps ▸ Installed apps ▸ StageWall Production / StageWall Display.

The build code comes from the app's own code, so StageWall Production and StageWall Display made from the same code show the same build code, on Mac and on Windows.

---

## Quick start

**On one computer:** install StageWall Production, open it, and start building. Add LED screens, load media onto them, and press **Go** to play a scenario.

**With display computers:**
1. Install **StageWall Display** on every display computer. Install it on the Production computer too if that computer's own monitors should show outputs.
2. Open StageWall Display. It goes full screen, black with the StageWall logo, and its status line shows whether it's connected.
3. In StageWall Production, open **Display computers** (top bar). Every StageWall Display on the network is listed; click **Add**. It gets a display number (Display 1, 2, 3…), shown on its screen.
4. Open **Output Mapping**, select an output screen, and under **Device** pick a display of a display computer.
5. Press **Go**. The show, its media and every change reach the display computers by themselves.

---

## Using StageWall Production

On Windows, use **Ctrl** where this guide says Cmd.

### Projects

Every show lives in its own project folder in **Documents/StageWall**:

```
Documents/StageWall/Gala Night/
  Gala Night.json   the show
  video/            videos and pictures
  audio/            audio
  obj/              3D models
```

- **New** asks for the project name and creates its folder. A name that's already used is refused.
- Media you load is **copied** into the project's folders; your original files stay where they are.
- The show saves itself a moment after every change. **Save** (Cmd/Ctrl+S) saves it right away.
- **Open** a show from anywhere (.zip or .json): Production makes a project folder for it and copies its media in. Opening a project's own .json opens it in place.
- Production reopens the project you last worked on when it starts.
- **File ▸ Show Project Folder** opens the current project's folder.
- **Version history:** while you work, Production keeps a version of the show every 5 minutes (the last 20) in the project's `history` folder. **File ▸ Restore a Previous Version** lists them; restoring one keeps the show you leave in the list too.
- **File ▸ Media Library** lists every media file of the show: its size, picture size and length, where it's used, and **Show in Folder**. Files that went missing from the project folder are listed with **Find…**, which puts the file you pick back everywhere it was used. Videos larger than 4096 px are flagged (see below).

### Screens and media

- Load media per screen: select a screen and use **Load media for this screen** in the inspector, or drop an image or video onto the 3D view. Drop an OBJ file to import a 3D model. A screen left on **Default** shows the show's default content.
- **Screens are shared by all scenarios.** Adding, duplicating or deleting a screen, changing its size (panels, panel size, pixel pitch, curve), or moving or turning it applies to every scenario. Each scenario keeps its own content and media for each screen.
- **Curved screens:** a screen's **Curve** can be a **Single curve** (one angle across the whole screen) or **Multiple points**. With multiple points, the screen is split into sections, each with its own number of panels and its own angle. Positive angles wrap toward the audience, negative away.
- **Layers and crawl text:** each screen can stack layers on top of its content (Inspector ▸ Layers ▸ **+ Add layer**). A layer can be media, a test pattern, colour bars, a hue sweep, rings, a text crawl or black, each with its own fit. A layer can be shown or hidden and moved up or down. Layers appear as their own timeline rows and reach the 3D view, the outputs and the display computers.
- **Live input:** a screen's content can be **Live input (camera or capture card)**. Each computer that shows it uses its own input of that name, so a display computer shows the capture card plugged into it, and Production shows its own for the preview. On a Mac, allow camera access the first time.
- **Large videos:** many graphics chips can't decode H.264 video larger than 4096 px smoothly. Production warns when you load one; split such a video into parts of 4096 px or less (for example one per display computer), use HEVC if every computer supports it, or convert it to HAP.
- **HAP video:** HAP, HAP Alpha, HAP Q and HAP Q Alpha .mov files play directly, on Production and on display computers. See [HAP video, and converting ProRes to HAP](#hap-video-and-converting-prores-to-hap).
- **NDI sources** can be shown through a Live input. See [Showing an NDI source](#showing-an-ndi-source).
- **Number boxes take calculations:** for example `18*0.5`, `3840/128` or `(6+4)*2` (`x`, `×` and `÷` work too). Press **Enter** or leave the box to apply it. **↑ / ↓** step the value, and Shift makes the steps 10× larger.

### HAP video, and converting ProRes to HAP

HAP is a video format made for show playback: the graphics card unpacks most of it, so large videos and several videos at once play smoothly, and seeking is quick. The files are much bigger than H.264, so keep media on an SSD and use a wired gigabit network.

| Format | Use it for |
|---|---|
| **HAP** | Smallest files, good quality |
| **HAP Q** | Best quality, larger files: the usual choice for LED content |
| **HAP Alpha** | Content with transparency |
| **HAP Q Alpha** | Best quality with transparency |

Good to know:
- StageWall plays the picture of a HAP file, **not its sound**. Load the sound as a separate audio file.
- The width and height must be **multiples of 4**.
- HAP plays in StageWall Production and StageWall Display. The web version, StageWall Previz, doesn't play it.
- HAP R isn't tested.

**ProRes doesn't play in StageWall** on every computer, so convert it to HAP first. Any one of these does it:

**ffmpeg** (free, Mac and Windows). HAP Q:

```bash
ffmpeg -i input.mov -c:v hap -format hap_q -chunks 4 -an output.mov
```

- With transparency (ProRes 4444): `-format hap_alpha`. Smaller files: `-format hap`.
- If ffmpeg says the size is *not multiple of 4*, add `-vf "crop=trunc(iw/4)*4:trunc(ih/4)*4"` before `-c:v`; it trims up to 3 pixels.
- `-chunks 4` lets several processor cores unpack each frame. Use 8 for 4K and larger.
- The sound, as its own file: `ffmpeg -i input.mov -vn output.wav`
- A whole folder on a Mac: `for f in *.mov; do ffmpeg -i "$f" -c:v hap -format hap_q -chunks 4 -an "${f%.mov}_hap.mov"; done`

**AVF Batch Exporter** (free, Mac), from [VIDVOX](https://docs.vidvox.net/avf-batch-exporter): add the files, choose a Hap format and export.

**Adobe Media Encoder, Premiere Pro or After Effects**, with the free community [Hap exporter](https://github.com/disguise-one/hap-encoder-adobe-cc/releases). Its makers list Adobe CC 2019 and 2020 as tested; if it doesn't appear in your version, use ffmpeg.

### Showing an NDI source

StageWall doesn't receive NDI by itself. The free [NDI Tools](https://ndi.video/tools/) turn an NDI source into a camera, and StageWall shows that camera as a **Live input**.

1. Install NDI Tools **on every computer that shows the source**: each display computer, and Production if you want to see it in the preview.
2. Start the tool and pick the NDI source:
   - **Windows:** **NDI Webcam Input**. Right-click its icon in the system tray and choose the source.
   - **Mac:** **NDI Virtual Input**. The first time, it asks to install its camera extension; allow it. Then choose the source from its icon in the menu bar.
3. In Production, select the screen, set its content to **Live input (camera or capture card)** and pick the NDI camera in the inspector.

Good to know:
- The camera's name must be the same on each computer. Mac and Windows name it differently, so with a mix of both, choose **First input on each computer** and leave no other camera connected.
- The picture passes through one more program, so expect some delay, and display computers don't show it frame-locked to each other. For content that must match across screens, play files.
- If the camera doesn't show up on a Mac, update NDI Tools and macOS first: NDI lists known problems with Virtual Input on some versions.
- Set the tool to start with the computer on unattended display computers.

### Scenarios

- **Go** (or a scenario's number key, 1–9) plays a scenario from its start on everything: the outputs, the display computers and Production's own view. The playing scenario shows as a solid blue row with ▶.
- **Clicking another scenario's name** opens it for editing while the show keeps running. Production's view and timeline show the scenario you clicked, while the outputs and display computers keep playing the one you pressed Go on. Your edits reach the outputs when you press Go on that scenario.
- **Add** while the show plays works the same way: the new scenario opens for editing, and the playing one keeps running without a blank frame.
- While you edit, the **play button** pauses and resumes the playing scenario, and **Go** on another scenario puts that one on the outputs; you keep editing. Clicking the playing scenario's name brings you back to it.

### Output Mapping

Click **Output Mapping** in the top bar to open it in its own window. The **3D stage shows the Composition**: each LED screen shows its own real-size area of it. The **outputs** are what goes to your devices.

- **Screens (outputs):** add as many as you need with **+ Screen**. Each one has:
  - its own resolution;
  - a **Device**: *Disabled*, or a display of a display computer;
  - colour controls;
  - **Identify**, which shows the screen's name on its output.
- **Slices:** add slices with **+ Slice**. You can rename (double-click), duplicate, reorder, enable or delete them.
  - **Composition** tab: every LED screen at its real pixel size, arranged as the stage is seen from the front, without overlaps. The composition sizes itself to fit; type a size to set it yourself, and **Fit to screens** goes back to auto. A slice made for an LED screen covers exactly that screen's pixels and follows it, and **Snap to LED screen** puts it back.
  - The switch at the top of the Composition tab says what dragging moves. With **LED screens** on, you drag screens around the composition; **Auto-arrange screens** puts them back. With **Slices** on, you move and resize slices.
  - **Output Transformation** tab: where each slice goes on its output. You can move, scale, rotate or flip it, or use *Edit points* for a corner-pin warp. Slices snap to the screen's edges and to each other.
  - **Mask** (rectangle, ellipse or your own points), **soft edge** on each side, and **colour** controls for each slice.
- **Keys** (click the canvas first): arrows nudge by 1 px, Shift+arrows by 10 px. Cmd/Ctrl+D duplicates, Delete removes, Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z undo and redo.
- **Presets:** save the whole output setup by name and load it later.
- **File ▸ Export Pixel Maps** saves a picture of each output at its resolution, showing every slice with its size, position and the part of the composition it shows, plus **Slices.csv** with every slice's numbers: what you need to set up LED processors.
- **Full resolution:** display computers draw each output at its real pixel size, up to 16384 px, and draw only the part of the composition their outputs use, at exactly the detail they show. A very wide composition no longer loses sharpness.

### Shows work in the web version too

- **From Production to StageWall Previz:** **File ▸ Export for StageWall Previz…** (Cmd/Ctrl+Shift+E) saves one **.zip** with the show and all its media. Open it in Previz with **Open** and everything is there, media included. A project's own .json also opens in Previz, but without its media: a .json never contains media files.
- **From StageWall Previz to Production:** save in Previz (a show with media saves as a .zip) and **Open** it in Production. Production makes a project folder for it and copies the media in.
- Screens, scenarios, media, models, timeline and audio come through both ways. The web version has no Output Mapping, but it keeps the mapping in the file.

---

## Display computers

### StageWall Display

StageWall Display fills its main screen: black, with the StageWall logo and its **display number**. It also shows each screen's resolution, refresh rate and colour depth. On a scaled (Retina or high-DPI) screen it shows the scaled size and the real pixel count, and outputs use the real pixels. Press Esc to leave full screen.

- It sits in the **system tray** (Windows) or the **menu bar** (Mac). The icon's menu shows or hides its screen and quits it, and double-clicking the icon shows or hides the screen.
- **File ▸ Minimize** (Cmd/Ctrl+M), the window's minimize button and the tray's **Hide** put its screen out of the way without stopping it. The window moves beyond every monitor and keeps drawing, so its outputs keep every video frame. To bring it back, click its taskbar icon, use the tray menu, or open StageWall Display again.
- If it doesn't appear in Production's list (some networks block discovery), type the Director's IP address on its status screen.

### Controlling display computers from Production

In **Display computers** (top bar), each added display computer has a card showing:
- its displays (resolution, refresh rate, colour depth) and which output each one shows;
- whether the show is loaded, and how closely it's in sync;
- its **storage**: free space, how much StageWall's media takes, and how much the current show doesn't use;
- its **graphics card**: name, temperature and load, read every 5 seconds. Production's own card is shown at the top of the panel.

What a computer can report about its graphics card:

| | Load | Temperature |
|---|---|---|
| Windows, NVIDIA card | Yes | Yes |
| Windows, AMD or Intel card | Yes | No |
| Mac | Yes | No: macOS doesn't give it to apps |

From its card you can:
- **Identify** it: show the computer's name on its outputs.
- Switch **Audio on / Audio off** and set its **Volume**. Each display computer plays the show's audio from its own sound output, in sync. The timeline's volume only changes the sound on the Production computer.
- Use **Remote control**: see its screens live and use its mouse and keyboard. On a Windows display computer, ⌘ is sent as Ctrl.
- **Relaunch app**, **Restart computer** or **Shut down** it.
- **Clear unused media**: delete media files the current show doesn't use.
- **Update StageWall Display**, shown when the display computer runs a different build than Production. It downloads Production's build over the network (every file checked), restarts on it (its outputs are dark for a few seconds) and rejoins the show. The update is kept in StageWall Display's own data folder until you install a new StageWall Display by hand. A StageWall Display installed before build codes were added doesn't report its build and can't be updated this way; install the new one by hand once.

Only the Production a display computer is added to can control or update it. **Remove** lets a display computer go.

### How the show reaches display computers

- Everything is sent automatically: the show, every edit, Go, play and pause, seeking and the clock.
- Each display computer downloads only the media its own outputs need. Files are identified by their content (SHA-256), checked after download and kept on its disk, so nothing downloads twice, even after a restart. Videos are sent and played as they are, with no converting.
- When the show changes (a new scenario or a setting), display computers keep playing the videos they already have; only new media is loaded.
- **If Production closes or is minimized,** display computers keep playing on their own clock: the scenario loops or moves to the next one as set. When Production opens again with the same project, it first loads its own media. It then lines up on the exact frame the display computers are playing and takes charge without a jump. Clicking around while it starts doesn't interrupt this; pressing play, pause or Go puts you in charge right away.
- **StageWall Display on the Production computer** is added by itself and drives that computer's own monitors like any display computer. Production doesn't start it unless you switch on **File ▸ Start StageWall Display with Production**.
- **Smooth sync:** a display computer that drifts from Production's clock catches up by playing up to 8% faster or slower, which you can't see, instead of jumping. Only when you seek, press Go, or it is more than a second off does it jump to the right frame.
- **Preloading:** the videos of the scenarios that aren't playing wait, paused, on their first frame, so Go starts them at once with no black or frozen frame.
- **3D preview:** while a display computer is connected, Production's 3D view switches by itself to a lighter preview (30 frames a second, lower resolution) to save the Production computer's graphics card. What the display computers show doesn't change.

### Health and safety nets

- **Health:** each display computer's card shows its frame rate and dropped video frames next to its sync. Production warns as soon as a display computer drops off the network, falls more than half a second out of sync, plays below 24 frames a second, drops many frames, or its graphics card reaches 85 °C. The card is marked red, and the **Display computers** button shows ⚠ with the count.
- **Watchdog:** if StageWall Display's page crashes, or stops responding for 8 seconds, it restarts by itself and rejoins the show.
- **Start at Login:** StageWall Display's File menu can start it when you log in (Mac and Windows), for unattended display computers.
- **Backup Production:** a second Production can stand by for the main one. Open the same project on it (copy the project folder), and in its **Display computers** panel set **Backup for** to the main Production. It watches the main one every second and learns its display computers. If the main one stops answering for 3 seconds, the backup adds those display computers and takes over at the exact frame they're playing, without a jump. It then stays in charge until you choose otherwise.

### System refresh rate

At the top of Display computers (60 Hz by default). Choosing a rate reads every display's refresh rate, on Production and on every display computer, and lists any that differ. **Check displays** opens the list at any time. Tick the displays to change and press **Change**; on Windows this uses the display settings, on a Mac its display modes. Each row shows the new rate, or the reason the system gave if it didn't change. The change stays after a restart.

### Network

- **Ports:** 47810 TCP on Production, 47812 TCP on each display computer, 47811 UDP for discovery, and for show control 47815 TCP (HTTP) and 47816 UDP (OSC) on Production.
- Production only answers computers on the local network (private address ranges, or the same subnet as one of its network ports, such as a 2.x.x.x show network).
- **Show network password:** on a display computer, **File ▸ Show Network Password** sets one. A Production then has to type it once to add that display computer, and a wrong one is refused. The Production it's already added to stays connected. Without a password, use StageWall on your show network, not a public one.

### Show control (OSC, HTTP, MIDI)

Other systems can run the show: Stream Deck with Companion, QLab, a lighting desk, or a script. **File ▸ Show Control** in Production lists the commands and this computer's address. Only computers on the local network are answered.

| | HTTP (port 47815) | OSC (UDP port 47816) |
|---|---|---|
| Go scenario 3 (or by name) | `/go/3`, `/go/Intro` | `/stagewall/go 3` |
| Next / previous scenario | `/next`, `/prev` | `/stagewall/next`, `/stagewall/prev` |
| Play, pause, toggle | `/play`, `/pause`, `/toggle` | `/stagewall/play`, `/stagewall/pause`, `/stagewall/toggle` |
| Production's volume | `/volume/80` | `/stagewall/volume 0.8` |
| A display computer's volume | `/display/2/volume/60` | `/stagewall/display/2/volume 0.6` |
| What's playing (JSON) | `/status` | |

**MIDI** (any MIDI input on the Production computer): **Program Change** 1 starts scenario 1, 2 starts scenario 2 and so on, and **Control Change 7** sets the volume. With **Follow MIDI timecode** switched on in Show Control, the playing scenario's time follows incoming MTC, and it plays and pauses with it. Set the timecode at which the scenario starts there.

The scenario that starts by itself when the playing one ends is marked **NEXT** in the scenario list.

---

## Troubleshooting

**Playback is slow on a Windows laptop** (ASUS ROG and other laptops with two graphics chips)
- In **Settings ▸ System ▸ Display ▸ Graphics**, add StageWall Production and StageWall Display and choose **High performance**.
- On an ASUS ROG laptop, set **GPU Mode** in Armoury Crate to **Standard** or **Ultimate**, not Eco, and run on the charger: on battery, Windows slows the graphics card down.
- Update the graphics driver.
- **Help ▸ Check for Updates** looks for a newer release on GitHub (Production also looks by itself a minute after it starts).
- **Help ▸ Graphics Info** shows which graphics chip StageWall uses. If it's drawing without the graphics card, StageWall shows a warning at the top of the window.

**A display computer doesn't appear in Production**
- Both computers must be on the same network, and the network must be **Private** on Windows.
- Allow the app on the network: Local Network on a Mac, Firewall (Private networks) on Windows.
- Type the Director's IP address on StageWall Display's status screen.

**macOS says the app can't be opened**
Use **Open Anyway** (macOS 15 and later) or right-click ▸ **Open** (macOS 12 to 14), as described in [Install](#mac).

**Windows says "Windows protected your PC"**
Click **More info** ▸ **Run anyway**.

---

## Build the installers yourself

### In the cloud (GitHub Actions)

The workflow `.github/workflows/build-macos.yml` runs on GitHub's Macs every time you push to `main`. It builds every installer: StageWall Production and StageWall Display for Mac (Apple silicon and Intel, .pkg and .dmg each) and for Windows (Setup.exe). Download them from **Actions ▸ latest run ▸ Artifacts ▸ StageWall-installers**. Pushing a version tag such as `v1.3.0` also publishes them as a GitHub Release, which is what **Check for Updates** looks at.

### On a Mac

| Double-click | Builds |
|---|---|
| `Make Installer (Chromium).command` | StageWall Production for Mac (.pkg and .dmg in `build/`) |
| `Make Display Installer.command` | StageWall Display for Mac (in `build-display/`) |
| `Make Windows App.command` | StageWall Production and StageWall Display for Windows (Setup.exe and a portable .zip of each, in `build-windows/`) |
| `Make Installer.command` | A lighter Mac-only edition on Apple's WebKit engine, without display computers |

The first time, right-click the file ▸ **Open**. The Windows build needs NSIS (`brew install makensis`). From Terminal, `./build.sh` and `./build-windows.sh` do the same, with `ROLE=display` for StageWall Display and `ENGINE=chromium` for the full Mac edition.

**Removing the Mac security warning** needs a paid Apple Developer account. Set these before running `./build.sh`, and it signs and notarizes the build:

```bash
export DEV_ID_APP="Developer ID Application: Your Name (TEAMID)"
export DEV_ID_INSTALLER="Developer ID Installer: Your Name (TEAMID)"
export NOTARY_PROFILE="ledviz"   # set up once: xcrun notarytool store-credentials ledviz
ENGINE=chromium ./build.sh
```

### Updating the page from the web version

The app's page is `LEDVisualizer/Web/index.html`, built from the same page as StageWall Previz. StageWall Production adds Output Mapping and the display-computer features, and works offline: the web version's CDN links are replaced with local copies.

| Web version | StageWall Production |
|---|---|
| `https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js` | `vendor/three/three.min.js` |
| `…/examples/js/controls/OrbitControls.js` | `vendor/three/OrbitControls.js` |
| `…/examples/js/controls/TransformControls.js` | `vendor/three/TransformControls.js` |
| `…/examples/js/loaders/OBJLoader.js` | `vendor/three/OBJLoader.js` |
| Google Fonts stylesheet link | `vendor/fonts/fonts.css` |

### Testing on real hardware

The automatic tests can't measure real playback or the Mac- and Windows-only parts. [TESTING.md](TESTING.md) is the checklist to run on a Mac and a Windows PC before a release.

### Project layout

```
chromium/                      App shell (Electron), the same for Mac and Windows
  main.js                      Windows, menus, tray, StageWall Display mode
  net.js                       Production and display computers: show server, discovery, media, updates
  remote.js                    Remote control: screen capture, mouse and keyboard
  project.js                   Project folders in Documents/StageWall
  hz.js, native/               Reading and setting display refresh rates
  build.js                     The build code shown in Help ▸ About
  control.js                   Show control: HTTP and OSC
  gpu.js                       Graphics-card temperature and load
LEDVisualizer/Web/             The app's page (index.html) with three.js and fonts
LEDVisualizer/, *.xcodeproj    The WebKit edition (Mac only)
installer/                     Mac .dmg/.pkg art, StageWall Display pages, Windows (NSIS) script and icon
build.sh                       Builds the Mac apps, .dmg and .pkg
build-windows.sh               Builds the Windows Setup.exe and portable .zip
Make *.command                 Double-click builders for a Mac
.github/workflows/             The cloud build
```
