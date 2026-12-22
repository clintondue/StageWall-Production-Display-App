# StageWall Production for macOS

**Version 1.2**

StageWall Production is the native Mac app version of [the web app](https://github.com/clintondue/3D-LED-Visualizer-web). It uses the same `index.html`, so the design and features are identical. It runs fully offline (three.js and the Inter / Space Grotesk fonts are bundled), and it works on Apple silicon and Intel Macs running macOS 12 Monterey or later.

## Build every installer in the cloud
Push this folder to a GitHub repository and GitHub's Macs build all four installers (StageWall Production and StageWall Display for Mac, both Windows Setup.exe): Actions tab ▸ latest run ▸ Artifacts ▸ **StageWall-installers**. See `.github/workflows/build-macos.yml`.

## Make the installer

### Option 1: on your MacBook (about 1 minute)
1. Unzip this folder, then **right-click `Make Installer.command` ▸ Open**. The first time, macOS asks you to confirm because the file came from the internet.
2. If the Mac doesn't have Apple's free Command Line Tools yet, a window offers to install them. Accept, wait for it to finish, then open `Make Installer.command` again.
3. When the build finishes, the `build` folder opens with:
   - **`StageWall-Production-1.0.pkg`**: the step-by-step installer (Welcome ▸ Install ▸ Done). It installs into Applications.
   - **`StageWall-Production-1.0.dmg`**: the drag-to-Applications disk image.

Either one installs the same app. On the Mac that built them, both open without any security prompts.

> The first build may ask whether Terminal can control Finder. That permission only sets up the look of the .dmg window (background and icon positions). If you say no, the disk image still works with a plain window.

### Option 2: in the cloud with GitHub Actions (no Xcode needed)
Put this folder in a GitHub repository. The included workflow (`.github/workflows/build-macos.yml`) then builds the .dmg and .pkg on GitHub's Macs every time you push. Download them from **Actions ▸ latest run ▸ Artifacts**. To publish them as a GitHub Release, push a tag such as `v1.0`.

### Installing on other Macs
The app is signed "ad-hoc", which is free but means macOS doesn't know who made it. On another Mac, the first time you open the .pkg, the .dmg or the app, macOS shows a warning. Then:
- **macOS 15 and later:** open **System Settings ▸ Privacy & Security**, scroll down, click **Open Anyway** and confirm.
- **macOS 12–14:** right-click the file ▸ **Open** ▸ **Open**.

To get rid of these warnings, you need a paid Apple Developer account ($99/year). Set these before running `./build.sh`, and it signs and notarizes everything:
```bash
export DEV_ID_APP="Developer ID Application: Your Name (TEAMID)"
export DEV_ID_INSTALLER="Developer ID Installer: Your Name (TEAMID)"
export NOTARY_PROFILE="ledviz"   # set up once: xcrun notarytool store-credentials ledviz
./build.sh
```

### Working on the code
Open `LEDVisualizer.xcodeproj` in Xcode and press ⌘R to run the app.

## If the 3D view doesn't start (Chromium version)
On some Macs, Apple's WebKit engine (used by Safari and by this app) can't start 3D graphics. The app then says "WebGL (3D graphics) could not start". First try the fixes in **Fixing WebKit's 3D** below. If they don't help, build the same app on Chromium, Chrome's engine:

1. Right-click **`Make Installer (Chromium).command`** ▸ **Open**.
2. It downloads the Chromium engine once (Electron, about 100 MB, checked against its official checksum), then builds the same .pkg and .dmg as usual. It doesn't need the Command Line Tools.
3. Install the new .pkg. It replaces the WebKit version in Applications. The app looks and works the same, but it's larger (about 250 MB).

Note: the stage saved inside the app doesn't carry over between the two versions. Use **Save** first and **Open** the show file in the new version.

### Fixing WebKit's 3D
- **Lockdown Mode** (System Settings ▸ Privacy & Security ▸ Lockdown Mode) turns off WebGL in Safari and in apps like this one. Turn it off, or in Safari exclude your site.
- **Restart the Mac.** WebKit's graphics helper can get stuck until it's restarted.
- **Update macOS** (System Settings ▸ General ▸ Software Update).
- **Safari only:** if Safari ▸ Settings ▸ Advanced ▸ "Show features for web developers" is on, check that WebGL hasn't been turned off under **Develop ▸ Feature Flags**.

## What the Mac version adds
- A dark window whose title bar blends into the app's header bar
- Native **Open** dialogs for show files, OBJ models, media and audio
- Native **Save** dialogs for shows, media and WAV exports (the page's downloads)
- Your stage autosaves between launches (localStorage, the same as in the browser)
- A full Mac menu bar: Edit (copy/paste in fields), View ▸ Zoom / Full Screen (⌃⌘F), Help ▸ Open the Web Version
- Tooltips that show ⌘ instead of Ctrl
- Links to the web open in your default browser

## Loading media
Media is loaded per screen, the same as the web version: select a screen and use **Load media for this screen** in the inspector, or drop an image or video onto the 3D view to put it on the selected screen. Drop an OBJ file to import a model. The bottom bar has no content menu, mapping menu or Load media. A screen left on **Default** shows the show's default content.

## Shows work in both the web version and the Mac app
A show saved in the web version (a `.json`, or a `.zip` with its media) opens in the Mac app, and a show saved in the Mac app opens in the web version. Both use the same file format.
- Screens, scenarios, media, models, timeline and audio come through both ways.
- The web version has no Output Mapping, but it keeps the mapping in the file. A show you mapped in the Mac app keeps its screens, slices and devices after you open and save it on the web.
- A screen added or duplicated on the web gets its own slice when the show opens in the Mac app. A screen deleted on the web loses its slice.

## Projects
StageWall Production keeps every show in its own project folder in **Documents/StageWall**:

```
Documents/StageWall/Gala Night/
  Gala Night.json   the show
  video/            videos and pictures
  audio/            audio
  obj/              3D models
```

- **New** asks for the project name and creates its folder (a name that's already used is refused).
- Media you load is **copied** into the project's folders; your original files stay where they are. The show saves itself into the project a moment after every change, and **Save** (Ctrl/Cmd+S) saves it right away.
- **Open** a show from anywhere (a .zip or .json): Production makes a project folder named after it and copies its media into video/, audio/ and obj/. Opening a project's own .json opens it in place.
- When StageWall Production starts, it reopens the project you were last working on.
- **File → Show Project Folder** opens the current project's folder.
- The web version still saves and opens single .json/.zip files, and project .json files open there too (without the media).

## Number boxes
Every number box takes a calculation as well as a number, for example `18*0.5`, `3840/128` or `(6+4)*2` (`x`, `×` and `÷` work too). Press **Enter** or leave the box to apply it; a calculation that can't be worked out flashes the box red. **↑ / ↓** step the value, with Shift for steps 10× larger. This works in the main window and in Output Mapping.

## Layers and crawl text
Each screen can stack any number of **layers** on top of its content (Inspector → Layers → **+ Add layer**): media, test pattern, colour bars, hue sweep, rings, text crawl or black, each with its own fit, shown or hidden, and moved up or down. Layers appear as their own rows on the timeline, are drawn in the Composition (so they reach the 3D view, the outputs and the display computers), and their media is sent to display computers like any other. A **text crawl** has its own text per screen and per layer, on a transparent background. The same as the web version.

## Curved screens
A screen's **Curve** can be a **Single curve** (one angle across the whole screen) or **Multiple points**: the screen is split into sections, each with its own number of panels and its own angle, so the curvature can change along the screen (for example flat in the middle and curved at the ends). Panels wide follows the sections. Positive angles wrap toward the audience, negative away. Shows with curve points open the same way in the web version.

## Scenarios
- **Go** (or a scenario's number key, 1–9) plays a scenario from its start on everything: the outputs, display computers and Production's own view. The playing scenario is shown as a solid blue row with ▶ in the scenario list.
- **Add** while the show plays does the same: the new scenario opens for editing, and the playing one keeps running on the outputs and display computers without a blank frame. Display computers keep every video they're already playing when the show changes (a new scenario, a setting); only media that is new gets loaded.
- **Clicking another scenario's name** opens it for editing while the show keeps running: Production's 3D view and timeline show the clicked scenario, stopped at its start, while the outputs (output windows and Output Mapping) and display computers keep playing the scenario you pressed Go on, with its video and sound, on its own clock. Your edits don't reach the outputs until you press Go on that scenario.
- While you edit, the **play button** pauses and resumes the playing scenario, and **Go** on any other scenario puts that one on the outputs instead; you keep editing.
- **Clicking the playing scenario's name** brings you back to it, still running from where it is.
- Switching to another scenario during editing cuts straight to it (no crossfade).
- **Screens are shared by all scenarios.** Adding, duplicating or deleting a screen, changing its size (panels, panel size, pixel pitch, curve), or moving or turning it (X, Y, Z, tilt, yaw, roll) applies to every scenario: a screen you add is in every scenario at the same place. Each scenario keeps its own content and media for each screen.

## Production and Display computers
StageWall Production can drive other computers on the network. The editing Mac is the **Production**. Other Macs and Windows PCs run StageWall Production as **display computers**: they show the output screens you send them, in sync with the Director. This needs the Chromium build on the Mac.

**StageWall Display on the Production computer.** StageWall Production doesn't start StageWall Display by itself; switch on File → **Start StageWall Display with Production** if you want it to (it then starts Display on the same computer, if it's installed and not already running, with its own black screen hidden). A StageWall Display running on the Production computer is added to Display computers by itself. This computer's screens are then used through it like any display computer, and keep playing if Production closes. StageWall Display sits in the **system tray** (Windows) or the **menu bar** (Mac): its menu shows or hides its screen and quits it, and double-clicking the icon shows or hides the screen. Its **File → Minimize** (Ctrl+M / Cmd+M), the window's minimize button and the tray's Hide all put its own screen out of the way without stopping it: the window moves off-screen, beyond every monitor (and is made see-through and click-through as well), but keeps drawing, so its outputs keep every video frame. Brought back, it returns full screen to its own monitor. A really minimized or hidden window would only get about 4 new video frames a second. Click its taskbar icon, use the tray menu or open StageWall Display again to bring the screen back. Opening StageWall Display by hand also shows its screen.  Minimizing Production doesn't stop anything: its clock, content and outputs keep running, so display computers keep playing. Removing it from Display computers stops it being added again until you Add it.

**Output Mapping → screen → Device** offers **Disabled** and the displays of the display computers (this computer's own screens are among them, through StageWall Display). An output screen set to one of this computer's windows or displays in an older show keeps that setting.

**3D preview (less graphics card use on the Production computer):** while a display computer is connected, Production's 3D view is only a preview, so it switches by itself to a light preview: 30 frames a second, the screen's own resolution, and a composition picture half the size (a quarter of the pixels). With no display computer connected it runs at full quality. What the display computers show doesn't change, and the Output Mapping editor always shows its outputs live.

**Version and build:** **Help → About** (on a Mac also *StageWall Production → About*) shows the version, the build code and when it was built. The build code comes from the app's own code, so StageWall Production and StageWall Display built from the same code show the same build, wherever they were built.

**Updating StageWall Display from Production:** each display computer's card shows the build its StageWall Display runs. When it isn't Production's build, the card says so and offers **Update StageWall Display**. The display computer downloads Production's build over the network (each file checked), restarts on it (its outputs are dark for a few seconds) and rejoins the show. The update is kept in StageWall Display's own data folder and runs instead of the installed copy, until you install a new StageWall Display by hand, which then takes over. Only the Production a display computer is added to can update it. A StageWall Display older than this feature doesn't report its build and has to be installed by hand once.

**Storage and Clear unused media:** each display computer's card shows the drive its media is kept on (free space and total, a bar, and a warning when space runs low) and how much StageWall's media takes, with how much the current show doesn't use. **Clear unused media** deletes those unused files from that computer, after asking; the current show's media, in every scenario, stays, and a file is simply downloaded again if a later show needs it. The media download limit is no longer shown in the panel (no limit, unless set before). Videos are sent and played as they are: there is no video converting.

**If StageWall Production goes off**, display computers keep playing: the same scenario keeps running on its own clock, loops or moves to the next scenario at its out point as set, with its outputs and sound. When Production starts again (with the same project) it follows them: it opens the scenario they are playing, at the same point in time, playing or paused, and keeps which output goes to which display. Displays whose media hasn't changed don't reload it, and their outputs stay open. Production follows them when display computers appear within a minute of it starting. It first loads its own media; once its video plays smoothly, it asks the displays once more where they are and lines up on that exact frame. Only then does it take charge, and until then it sends them nothing (no time, no output changes), so they keep playing undisturbed while Production loads. Clicking in Production or using its menus while it starts doesn't stop this; only pressing play or pause, or starting a scenario with Go, puts you in charge right away.

**System refresh rate** (top of Display computers, 60 Hz by default): choosing a rate reads the refresh rate of every display in the system, Production's own and every connected display computer's, and if any runs at a different rate it opens a list of all the displays. **Check displays** opens the list at any time. Displays at another rate are ticked; tick or untick any display, then press **Change** to switch the ticked ones to the system rate (on Windows through the display settings, on Mac through the display modes, on Linux with xrandr). Each row then shows the new rate, or Windows' or macOS's reason if the display didn't change. A warning shows when a display may not offer the rate at its current resolution. The change stays after a restart.

**Set up a display computer: StageWall Display**
StageWall Display is the display-computer app: the same app, always in display mode, with its own name so it can sit next to StageWall Production.
- **Mac:** double-click **Make Display Installer.command**. The installers (`StageWall-Display-1.0.pkg` and `.dmg`) are in the `build-display` folder.
- **Windows:** run **StageWall Display Setup.exe**. It installs into Program Files, adds Start menu and desktop shortcuts, can start the app when Windows starts, and lets it through Windows Firewall on private networks. Build it with `ROLE=display ./build-windows.sh` (Setup.exe needs NSIS: `brew install makensis`). Windows may warn that it isn't signed: click **More info → Run anyway**.
- Any StageWall Production can also be a display computer: **File → Display Computer Mode**.

1. Open StageWall Display. It fills its main screen: black, with the StageWall logo, its **display number** (given by the Director when it's added: Display 1, 2, 3…) and each screen's resolution, refresh rate and colour depth. On a Retina (scaled) screen it shows the resolution macOS or Windows shows, then the real pixel count, for example 1440 × 900 · Retina 2880 × 1800 pixels; outputs use the real pixels. A refresh rate the system doesn't report is measured, and shown with ≈. A status line at the bottom says whether it's connected. Press Esc to leave full screen.
2. Allow it on the network when the system asks (macOS: Local Network; Windows: Firewall, Private networks).
3. It appears in every StageWall Production's **Display computers** list within a few seconds; add it there. If it doesn't appear (some networks block discovery), type the Director's IP address on its status screen instead.

**On the Director**
- **Display computers** in the top bar lists every StageWall Display on the network in one list. Ones you haven't added show Free (or In use by another Director) and an **Add** button (or **Take over** to take one from another Director). Added displays reconnect by themselves after either computer restarts; **Remove** lets one go.
- For each added display (with its number) it shows its displays (resolution, refresh rate, colour depth), what each one shows, whether the show is loaded and how closely it's in sync. **Identify** shows the computer's name on its outputs.
- **Audio:** each display computer downloads the show's audio and plays it from its own sound output, in step with the Director's clock. The **Audio on / Audio off** button on each display switches it, and its **Volume** slider sets that computer's level (0–100 %, kept on both sides). The timeline's volume and mute only change the sound on the Production computer, never on display computers; switch it off where several computers share one room, to avoid an echo. Production keeps playing its own sound too (mute it in Production's audio track if you only want the displays).
- **Remote control** opens a window with the display computer's screens live (pick one with the buttons at the top). Click the picture, then your mouse and keyboard work on that computer. While you're in control, the StageWall Display screen on that computer gets out of the way (see-through, its outputs keep playing smoothly) so you see its desktop; it comes back full screen a few seconds after you close the window. On a Windows display computer, ⌘ is sent as Ctrl, so ⌘C and ⌘V copy and paste there. A Mac display computer needs permission once, in System Settings → Privacy & Security: **Screen Recording** (to show its screen) and **Accessibility** (for mouse and keyboard); relaunch it after allowing.
- **Relaunch app**, **Restart computer** and **Shut down** control the display computer from here. Only the Director that added a display can do this. A Mac display asks once for permission to control System Events (needed to restart or shut down); click OK. A computer that's shut down has to be switched on again by hand.
- In **Output Mapping**, select an output screen and pick a display computer's display under **Device**. The output screen is set to that display's resolution, and the display computer opens it full screen there. One output screen per display.
- Everything is sent automatically: the show, every edit, Go, play/pause, seeking and the clock.
- **Media:** each display computer downloads only the media its own outputs need: the media of the LED screens that a slice of its assigned output screens covers, in any scenario, plus the show content. A display with nothing assigned downloads nothing. Files are identified by their content (SHA-256), checked after download and kept on the display computer's disk, so nothing downloads twice, even after a restart; videos then play straight from that disk. Up to 3 files download at once. Production shows a progress bar, file count and speed for each display, and **Media download limit** (top of Display computers) caps the total rate in Mbit/s so control traffic stays smooth. 3D models aren't sent to display computers, since they show no 3D view.
- If the Director quits, display computers keep showing and playing. When it's back, they reconnect, reload and keep their assignments.

**Network**
- Port 47810 (TCP, HTTP) on the Director, 47812 (TCP, HTTP) on each display computer (adding it, power, remote control), and 47811 (UDP) for discovery. The Director only answers computers on the local network (private address ranges, or the same subnet as one of its network ports, such as a 2.x.x.x show network).
- There's no password: use it on your show network, not a public one.
- Switch a computer back with **File → Director Mode**.

## Output Mapping
Output mapping is always on in the Mac app. The **3D stage shows the Composition**: each LED screen shows its own real-size area of it, including its own media, so the stage always matches what you see in the Composition tab. The **outputs** (screens of slices) are what goes to your devices: windows and displays show exactly what Output Transformation shows. A new show starts with one slice per LED screen. Click **Output Mapping** in the top bar to edit it. It opens in its own window: presets and the **Composition** / **Output Transformation** tabs along the top, **screens and slices** on the left, the canvas in the middle, and **properties** on the right. (The web version doesn't include Output Mapping.)

- **Screens (outputs):** add as many as you need with **+ Screen**. Each one has:
  - its own resolution;
  - its own **Device**: *Disabled*, a *Window*, or any connected display (HDMI, USB-C, AirPlay…), full screen at the display's resolution;
  - colour controls (opacity, brightness, contrast, RGB);
  - **Identify**, which shows the screen's name on its output.
- **Slices:** add free slices to any screen with **+ Slice**, and rename (double-click), duplicate, reorder, enable or delete them. Each slice has:
  - **Composition** tab: every LED screen at its **real pixel size** (a 2304×1024 screen takes exactly 2304×1024 composition pixels), arranged as the stage is seen from the front. Floors and ceilings sit in a row underneath, also at real size. Screens never overlap: a screen that's bigger at real size than it looks from the front (curved, turned to the side, or a finer pitch) pushes its neighbours aside just enough. Each screen shows what it's playing: the show content spans across them (as in *Span across screens*), floors and ceilings get the whole picture, and a screen with its own media shows that media. The composition sizes itself to fit ("auto"); type a size to set it yourself, and **Fit to screens** goes back to auto. A slice made for an LED screen covers exactly that screen's pixels and follows it when the screen changes, until you move or resize the slice; A slice's **Snap to LED screen** button puts it back. When you move or resize a slice, it snaps to the LED screens' edges, the composition's edges and other slices. The LED screens are outlined and named, and the area around them is darkened.
  - **Moving LED screens in the Composition:** the switch at the top of the Composition tab says what dragging moves. With **LED screens** on, drag a screen to place it anywhere in the composition: its slice follows, the 3D view updates, and the other screens move out of its way so nothing overlaps. It snaps to the other screens and the composition's edges, and the arrow keys nudge the selected screen (Shift for 10 px). **Auto-arrange screens** puts every screen back where the stage's front view places it. With **Slices** on, dragging moves and resizes slices as before.
  - **Output Transformation** tab: where it goes on its screen (move, scale, rotate, flip, or *Edit points* for a corner-pin warp). Only the slices are shown, each carrying what it captures in the Composition (after its colour, mask and soft edge). Moving a slice or dragging its corners snaps it to the screen's edges and to other slices, with a guide line while it's snapped; hold Shift while scaling to keep the shape instead.
  - **Mask:** rectangle, ellipse or your own points, with invert. Edit the points in the Composition tab: double-click an edge to add a point, right-click a point to remove it.
  - **Soft edge** on each side, with a curve, and its own **colour** controls.
- **LED screens:** each LED screen reads its pixels from a screen's output at its pixel map, placed automatically without overlaps; a new LED screen gets its own slice automatically.
- **Each tab shows only its own settings:** the Composition tab shows a slice's *Slice selection* (composition px), and the Output Transformation tab shows its *Output transformation* (output px). Soft edge, Mask and Colour show on both.
- **Keys** (click the canvas first): arrows nudge the selected slice by 1 px, Shift+arrows by 10 px; Cmd+D duplicates it; Delete removes it; Cmd+Z / Shift+Cmd+Z undo and redo.
- **Deleting an LED screen** removes it from every scenario and also deletes the slice that was made for it.
- To save work on slower Macs, the outputs are only drawn while the Output Mapping window or an output window is open. The 3D view always shows the Composition.
- **Presets:** save the whole output setup by name and load it later, or reset to the default (one screen, one slice per LED screen).
- The outputs show exactly what Output Transformation shows: only the slices. An LED screen's own media reaches it through the Composition and the slices that cover it.
- Every change shows live in the 3D view and on the outputs, including crossfades when you press Go. Shows from the earlier version open with their slices on Screen 1.

## Updating the visualizer
The app's page is `LEDVisualizer/Web/index.html`. The web version is built from the same page without Output Mapping, and with the CDN links below. When you change the web version, copy the new `index.html` here and swap the four CDN `<script>` tags and the Google Fonts `<link>` for the local files:

| Web version | Mac app |
|---|---|
| `https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js` | `vendor/three/three.min.js` |
| `…/examples/js/controls/OrbitControls.js` | `vendor/three/OrbitControls.js` |
| `…/examples/js/controls/TransformControls.js` | `vendor/three/TransformControls.js` |
| `…/examples/js/loaders/OBJLoader.js` | `vendor/three/OBJLoader.js` |
| Google Fonts stylesheet link | `vendor/fonts/fonts.css` (and delete the `preconnect` link) |

Then rebuild. If you leave the CDN links as they are, the app still works, but only while the Mac is online.

## Project layout
```
Make Installer.command       Double-click to build the installers
Make Installer (Chromium).command   Same, on the Chromium engine
chromium/                    Electron app shell for the Chromium version (Mac and Windows)
  net.js                     Director and display computers: show server, discovery, display mode
  remote.js                  Remote control of display computers: screen capture, mouse and keyboard
Make Display Installer.command  Double-click to build the StageWall Display installers (build-display/)
Make Windows App.command     Double-click on a Mac to build the Windows version
build-windows.sh             Builds the Windows Setup.exe and portable zip (ROLE=display for StageWall Display)
installer/display/           StageWall Display installer art and pages
installer/windows/           Windows installer (NSIS) script and icon
build.sh                     Builds the .app, .dmg and .pkg (Terminal or GitHub Actions)
installer/                   .dmg window background and .pkg installer pages
.github/workflows/           Cloud build on GitHub's Macs
LEDVisualizer.xcodeproj      Xcode project
LEDVisualizer/
  main.swift                 App entry point
  AppDelegate.swift          Window and theme colours
  MainMenu.swift             Menu bar
  WebViewController.swift    WKWebView host: file pickers, downloads, dialogs
  Info.plist / *.entitlements
  AppIcon.icns
  Web/                       The visualizer (index.html + vendored three.js and fonts)
```

## If playback is slow on Windows

StageWall asks for the fast graphics card on laptops with two graphics chips (ASUS ROG and other gaming laptops). If it's still slow:

- In **Windows Settings → System → Display → Graphics**, add StageWall Production (and StageWall Display) and choose **High performance** (your NVIDIA card).
- On an ASUS ROG laptop, set **GPU Mode** in Armoury Crate to **Standard** or **Ultimate**, not Eco, and run on the charger: on battery Windows slows the graphics card down.
- Update the graphics driver.
- **Help → Graphics Info** shows which graphics chip StageWall is using. If it's drawing in software, StageWall shows a warning at the top of the window.
