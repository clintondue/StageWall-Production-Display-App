# StageWall Production

**Version 1.5.2 · for Mac (Apple silicon and Intel) and Windows**

StageWall Production is a **Virtual Stage** and playback system for LED screens. You build your LED stage in 3D, put content on its screens, map the outputs, and play the show live on display computers across the network.

It comes as two apps, each for **macOS and Windows**:

| App | What it does |
|---|---|
| **StageWall Production** | Design the stage, edit scenarios and media, map outputs, and run the show. This is the control computer (the Director). |
| **StageWall Display** | Runs on each computer that drives LED processors or projectors. It plays the outputs Production sends it, in sync. |

Mac and Windows computers mix freely: a Mac Production can drive Windows display computers, and a Windows Production can drive Macs. Shows, projects and media are the same on both.

There is also a web version, **StageWall Previz**, for designing and showing a stage in a browser: **[open StageWall Previz](https://clintondue.github.io/3D-LED-Visualizer-web/)**. It opens and saves the same show files. See [StageWall Previz](#stagewall-previz).

---

## Download

| | Mac (macOS) | Windows |
|---|---|---|
| **StageWall Production** | `StageWall-Production-1.5.2-AppleSilicon.pkg` (M1 and later) or `-Intel.pkg`, or the `.dmg` | `StageWall Production Setup.exe` |
| **StageWall Display** | `StageWall-Display-1.5.2-AppleSilicon.pkg` (M1 and later) or `-Intel.pkg`, or the `.dmg` | `StageWall Display Setup.exe` |

- **Installers:** [StageWall-Downloads ▸ latest release](https://github.com/clintondue/StageWall-Downloads/releases/latest).
- **Newest build:** **Actions** ▸ the latest successful *Build installers* run ▸ **Artifacts** ▸ **StageWall-Windows**, **StageWall-Mac-Intel** or **StageWall-Mac-AppleSilicon**. They are kept for one day. You need to be signed in to GitHub to download artifacts.

**Which one to install:**
- **On the control computer:** StageWall Production's installer (`Setup.exe` on Windows, `.pkg` on a Mac). It installs **both** StageWall Production and StageWall Display.
- **On display computers:** StageWall Display's installer. It installs **only** StageWall Display.

On a Mac, a `.dmg` holds just the one app it's named after, to drag to Applications. Pick **AppleSilicon** for an M1 or later Mac ( ▸ About This Mac shows *Chip: Apple M…*) and **Intel** for an Intel Mac.

## System requirements

| | Mac | Windows |
|---|---|---|
| System | macOS 13 Ventura or later | Windows 10 or 11, 64-bit |
| Processor | Intel or Apple silicon (M1 and later) | 64-bit Intel or AMD |
| Graphics | Any Mac that runs macOS 13 | A graphics card with up-to-date drivers; a dedicated (NVIDIA / AMD) card for large shows |

Each Mac app comes as a native Apple silicon build and an Intel build. (The Intel build also runs on Apple silicon, through Rosetta 2, but the Apple silicon build is faster.)

For a show network, a wired gigabit network is recommended for display computers: media is copied to them over it.

---

## Install

### Mac

1. Open the **.pkg** and follow the steps (Welcome ▸ Install ▸ Done), or open the **.dmg** and drag the app to **Applications**.
2. The apps are not signed by a paid Apple developer account, so the first time macOS warns that it can't check who made them:
   - **macOS 15 and later:** open **System Settings ▸ Privacy & Security**, scroll down, click **Open Anyway**, and confirm.
   - **macOS 13 to 14:** right-click the file ▸ **Open** ▸ **Open**.
3. When asked, allow the app to find devices on your **Local Network**. Display computers and Production need this to find each other.

On a Mac used as a **display computer**, StageWall Display needs permission once for some features. It asks when they're first used:
- **Screen Recording** and **Accessibility** (System Settings ▸ Privacy & Security) for Remote control. Relaunch the app after allowing.
- Control of **System Events**, to restart or shut down the Mac from Production. Click **OK**.

### Windows

1. Run **StageWall Production Setup.exe** (installs Production and Display) or **StageWall Display Setup.exe** (installs only Display).
2. The installers aren't code-signed, so Windows SmartScreen may say it protected your PC: click **More info** ▸ **Run anyway**.
3. Choose the options and install. Each app installs into Program Files, with Start menu and desktop shortcuts. Setup also lets the app through **Windows Firewall** on private networks.
   - **StageWall Display Setup** can also start it automatically when Windows starts, which is useful for unattended display computers. StageWall Production Setup leaves that off.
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
1. Install **StageWall Display** on every display computer. The Production computer already has it, for outputs on its own monitors.
2. Open StageWall Display. It goes full screen, black with the StageWall logo, and its status line shows whether it's connected.
3. In StageWall Production, open **Screen Deck** (top bar). Every StageWall Display on the network is listed; click **Add**. It gets a display number (Display 1, 2, 3…), shown on its screen.
4. Open **Wall Patch**, select an output screen, and under **Device** pick a display of a display computer.
5. Press **Go**. The show, its media and every change reach the display computers by themselves.

---

## Using StageWall Production

On Windows, use **Ctrl** where this guide says Cmd.

### Demo show

The first time StageWall Production opens, it offers a **demo show**: a finished stage with four screens, three scenarios, video and music. It plays straight away. Press **1**, **2** and **3** to change the scene and **Space** to pause, and drag in the Virtual Stage to look around.

It's a normal project in **Documents/StageWall/StageWall Demo**, so change whatever you like. **Help ▸ Open the Demo Show** opens it again, or starts again with a new copy.

### Projects

Every show lives in its own project folder in **Documents/StageWall**:

```
Documents/StageWall/Gala Night/
  Gala Night.json   the show
  video/            videos and pictures
  audio/            audio
  obj/              3D models
  pdf/              PDF files, each with its pages in a folder beside it
  ppt/              PowerPoint files, the same way
  keynote/          Keynote files, the same way
  original/         the files that were converted (see Media formats)
```

- **New** asks for the project name and creates its folder. A name that's already used is refused.
- Media you load is **copied** into the project's folders; your original files stay where they are.
- If something can't be saved, for example because the drive is full, a red bar says what and stays until it is saved. Closing Production saves the last changes first.
- The show saves itself a moment after every change. **Save** (Cmd/Ctrl+S) saves it right away.
- **Open** a show from anywhere (.zip or .json): Production makes a project folder for it and copies its media in. Opening a project's own .json opens it in place.
- Production reopens the project you last worked on when it starts.
- **File ▸ Show Project Folder** opens the current project's folder.
- **Version history:** while you work, Production keeps a version of the show every 5 minutes (the last 20) in the project's `history` folder. **File ▸ Restore a Previous Version** lists them; restoring one keeps the show you leave in the list too. It also keeps the show as it was before each StageWall update. If a show file is damaged, for example by a power cut, Production says so when it opens and offers the last good version.
- **Shows from other versions:** a newer StageWall opens shows from every earlier version. The first time it does, it keeps the show as the earlier version left it. If a show was made with a newer StageWall than yours, Production opens it and tells you.
- **File ▸ Media Library** lists every media file of the show: its size, picture size and length, where it's used, and **Show in Folder**. Files that went missing from the project folder are listed with **Find…**, which puts the file you pick back everywhere it was used, and **Remove**. Until then they keep their place in the show: put the file back in the project folder and open the project again. Videos larger than 4096 px are flagged (see below).
- **File ▸ Clear Unused Media** (also a button in the Media Library) lists the files in the project folder that no scenario uses, and moves them to the Trash or Recycle Bin. The `original` folder is left alone. Undo and previous versions of the show can't bring back media that was cleared.

### Screens and media

- **The bottom panel's height:** drag its top edge up to see more tracks, or down for a larger 3D view. Double-click the edge for the usual height. It is remembered on this computer.
- **Load media in Ash View, the 3D view of your stage:** double-click a screen and choose **Load media…** (or **Add media as a layer…**), or drag a file from your computer onto the screen. The view shows which screen it will load on; dropped beside the screens, it goes to the selected one.
- Load media per screen: select a screen and use **Load media for this screen** in the inspector, or drop an image or video onto the 3D view. Drop an OBJ file to import a 3D model. A screen left on **Default** shows the show's default content.
- **Screens are shared by all scenarios.** Adding, duplicating, deleting or renaming a screen, changing its size (panels, panel size, pixel pitch, curve), moving or turning it, or switching it on or off applies to every scenario. While the timeline plays, a screen can't be switched on or off: pause first. **LED pixel look** and **People for scale** are the same in every scenario too. Each scenario keeps its own content and media for each screen.
- **Several screens at once:** Ctrl-click (Cmd on a Mac) screens in the list or the 3D view, Shift-click in the list for all in between, or press **Select several** above the list and click them. **Ctrl/Cmd+A** selects all, **Esc** goes back to one. Drag the handles to move or turn them together. The inspector moves them by a distance, lines them up with the main one, spaces them evenly or with a fixed gap, and gives them all the same panels, panel size or pitch. **Delete** removes them all. **Undo** takes each step back.
- **Curved screens:** a screen's **Curve** can be a **Single curve** (one angle across the whole screen) or **Multiple points**. With multiple points, the screen is split into sections, each with its own number of panels and its own angle. Positive angles wrap toward the audience, negative away.
- **Layers and crawl text:** each screen can stack layers on top of its content (Inspector ▸ Layers ▸ **+ Add layer**). A layer can be media, a test pattern, colour bars, a hue sweep, rings, a text crawl or black, each with its own fit. A layer can be shown or hidden and moved up or down. Layers appear as their own timeline rows and reach the 3D view, the outputs and the display computers.
- **Mapping, one clip on several screens:** double-click beside the screens in the 3D view (zoom out if they fill it). Choose a type and a video or picture, type a name if you like, and tick the screens it goes on (the ones you had selected are ticked). The name shows in the Mapping menu and on the timeline.
  - **Direct:** every screen shows the whole clip.
  - **Feed:** a window opens with the clip on the left and the screens on the right. Each screen starts with one rectangle, side by side on the clip. Drag a rectangle on the left to choose its part of the clip, and on the right to place it; a screen can have several. Hold **Shift** while you drag a corner to keep the rectangle's shape. **Ctrl-click** (Cmd on a Mac) chooses several, to move, resize (by the corners of the box round them), nudge, duplicate, flip, turn or delete them together. **Cut │** and **Cut ─** divide a rectangle where you click it, **Link sizes** (on to begin with) makes a new size on one side change the other in the same proportion (a screen that is full stays full when you resize its part of the clip, so no black shows between screens), **1:1 pixels** shows the clip pixel for pixel, and there are buttons to flip, turn by 90°, duplicate and delete. Arrow keys nudge, with Shift by 10 pixels. With **Snap** on, rectangles snap to the edges and the middle of the clip, the screen and each other, and a dashed line shows where.
  - **Parallel:** the clip is sent straight onto the stage from a frame in front of it, and keeps its size however far it goes. Each screen shows the part that lands on it, also when it is angled, curved or further back, and the gaps between screens stay gaps in the picture. The frame first covers all its screens. Move and turn it with the same handles as a screen, or type its width, height, position and aim in the inspector. With **Lock aspect ratio** on, width and height change together; off, the picture can be stretched, and **Clip's own shape** undoes that. **Fit to screens** covers the screens again, **From the front** and **From above** (for floors) turn it. When a screen moves, its part of the picture follows.
  - A mapping is a layer on each of its screens, with its own place on the timeline, fades and opacity. The clip's sound is one WAV with one **♪ Audio** row, under the first of its screens: its volume, **Mute** and **✕** are for the whole mapping. Each scenario has its own mappings. The menu lists them, to change the screens, the clip or the rectangles, or to remove them. A new clip can have another size: in a Feed every screen keeps its part of the picture, and in Parallel the frame takes the new clip's shape, unless you gave it its own.
  - Every display computer needs StageWall Display 1.5.2 or newer: an older one shows the whole clip on each screen of a Feed or Parallel mapping. StageWall Previz does that too for now.
- **Layer names:** type a name in the box at the top of a layer. The timeline shows it. An empty box goes back to Layer 2, Layer 3 and so on.
- **Layer size and position:** every layer has its own **X**, **Y**, **Width** and **Height** in the screen's pixels, measured from the screen's top left corner. **Fill screen** covers the whole screen again, **Centre** puts the layer in the middle. What hangs over the edge of the screen is cut off. **Delete layer** removes the layer; Undo brings it back with its media.
- **Layer opacity and blend:** every layer has an **Opacity** slider (double-click it for 100%) and a **Blend** menu: Normal, Add, Screen, Multiply, Overlay, Lighten, Darken, Soft light and Difference. The outputs follow while you drag.
- **When a layer shows:** drag the ends of a layer on the timeline to set its start and end, or drag it by its middle to move it. The exact times are under **Start, end and fades** in the inspector. A video in a layer starts when its layer starts.
- **Layer fades:** set **Fade in** and **Fade out** in seconds for each layer. The timeline shows them as slopes.
- **Keyframes:** move a layer, or change its size, opacity or rotation over time. Put the playhead at a moment, press **Add at playhead** under **Keyframes**, move the playhead and change the values: that adds the next keyframe. The diamonds on the timeline are the keyframes; drag them to change their time. The movement to the next keyframe can be **Smooth**, at a **Steady speed**, or a **Jump**.
- **Rotation, crop and mask:** turn a layer round its middle, cut its edges off in percent, or give it a shape: rectangle, rounded corners, ellipse, diamond or triangle, with a soft edge and inverted if you like. With **Another layer** as mask, a layer shows only where that other layer has a picture, such as a PNG with see-through parts.
- **Properties in a pop-up window:** double-click a screen's or a layer's name on the timeline, or a sound's name or wave. For a layer the window shows only that layer. For a sound it shows its length, format, volume (type it in percent if you like), mute and **pan** (left to right; it snaps to the centre, which a line marks) and the output channels it plays on; that goes for the scenario's audio, extra tracks and the sound of a video. Drag it by its title; Esc or ✕ closes it. A clip on several screens has one sound, so what you set on one screen goes for all of them.
- **Live input:** a screen's content can be **Live input (camera, capture card, NDI®, Spout, Syphon)**. Each computer that shows it uses its own input of that name, so a display computer shows the capture card plugged into it, and Production shows its own for the preview. On a Mac, allow camera access the first time. A layer can be a Live input too.
- **Web pages and live streams** are Live inputs as well. See [Web pages and live streams](#web-pages-and-live-streams).
- **Media formats:** the show runs on HAP video, WAV audio and PNG pictures. Anything else you add is converted by itself. See [Media formats](#media-formats).
- **NDI sources** on the network can be a Live input too, received by StageWall itself. See [Showing an NDI source](#showing-an-ndi-source).
- **Number boxes take calculations:** for example `18*0.5`, `3840/128` or `(6+4)*2` (`x`, `×` and `÷` work too). Press **Enter** or leave the box to apply it. **↑ / ↓** step the value, and Shift makes the steps 10× larger.

### Media formats

StageWall Production plays three kinds of media, and converts everything else to them when you add it:

| You add | It becomes |
|---|---|
| Video: MP4, MOV (H.264, HEVC, ProRes, DNxHD…), MKV, WebM, AVI, MXF, MPEG, MTS, WMV, FLV, 3GP, OGV, and pictures that move (GIF, PNG, WebP, AVIF) | **HAP** (.mov), or **HAP Alpha** if it has transparency |
| Audio: MP3, M4A, AAC, FLAC, OGG, AIFF, WMA, AC-3, DTS, TrueHD and others, or a video file | **WAV** (24-bit if the source is, otherwise 16-bit) |
| Pictures: JPEG, WebP, AVIF, GIF, BMP, SVG, TIFF, TGA, PSD, EXR, DPX, JPEG 2000, ICO | **PNG** |
| HAP Q and HAP Q Alpha | **HAP** and **HAP Alpha** |
| HAP and HAP Alpha (.mov), WAV and PNG | Used as they are |

- **Transparency is kept** from ProRes 4444 and 4444 XQ, HEVC with alpha, HAP Alpha, Notch LC, QuickTime Animation, CineForm, PNG in MOV, JPEG 2000, FFV1, Ut Video, MagicYUV, DXV 3, Flash VP6, WebM (VP8 and VP9) and uncompressed RGBA.
- **You can keep working.** Conversion runs in the background, with its progress and the time left at the bottom of the window and a **Cancel** button. With several files, the button beside it opens the list: put one **First**, or take one out with ✕. One long video is converted at a time; sound goes first, and pictures and short clips (under 40 MB) go alongside it. A new picture shows at once; a video or sound plays once it is converted, at the right moment of the show. With no show playing on this computer it uses the whole processor, below other programs. What it can't read is listed in `not-read.txt` in the app's data folder.
- **Display computers only get the converted file**, so a new video appears on the outputs once it's ready. Convert before the show, not during it.
- **Projects from before** are converted when you open them. Display computers play each file once it is converted, so open such a project well before the show.
- **Size and frame rate** stay the same. Nothing is scaled. The largest video is 16384 px on a side.
- **Originals** are kept in the project's **original** folder, because browsers can't play HAP: **Export for StageWall Previz** sends the original videos. If you don't use Previz, you can delete that folder to save space.
- **If a file can't be converted**, Production says why. **File ▸ Media Library** shows it as *not converted*, with a **Convert** button to try again.

A show playing on the same computer comes before converting. The converter then starts with half of the processor's cores, below other programs, and takes one more every few seconds while the show runs well. When frames are dropped it waits a few seconds (the bar says **waiting for the show**) and goes on with half as many. So it takes longer than with no show playing. For the smoothest show, convert your media beforehand or run StageWall Display on its own computer.

**A video's sound.** HAP carries no sound, so a video's own sound is saved as a WAV and gets its own **♪ Audio** row under that video on the timeline (layers too), with **Mute** and **✕** to remove it. Undo, or loading the video again, brings a removed sound back.
- It plays, pauses, loops and seeks with its video, on Production and on the display computers that show the video.
- **Mute** on its row silences just that video, and is saved with the show. A display computer's **Audio on / off** and **Volume** apply to it as well.
- **Download video audio as WAV** in the screen's inspector saves it as a file.
- The scenario's own audio track is separate. You can also choose a video file for it: only its sound is used.

**Disk and network.** HAP files are much larger than H.264, because they are made to play smoothly instead of being small. HAP needs up to about this much (HAP Alpha up to twice as much); simple content needs less:

| Video | At 25 fps | One minute |
|---|---|---|
| 1920 × 1080 | 26 MB/s | 1.6 GB |
| 3840 × 2160 | 104 MB/s | 6.2 GB |

Keep projects and display computers on an SSD, NVMe for 4K and larger, and use a wired network: 1 Gb/s copies about 6 GB a minute, 10 Gb/s about ten times that.

Good to know:
- **HDR video** (HDR10 and HLG, also from an iPhone) becomes SDR while it is converted: normal white turns into a bright grey, and highlights bend up to white instead of being cut off. Dolby Vision without HDR10 or HLG in it isn't supported.
- HEIC photos aren't supported: save them as JPEG or PNG.

**What StageWall can read.** It converts everything with its own code, the video chip and the decoders of the computer. No other program is needed, and FFmpeg isn't part of it.

| | Formats |
|---|---|
| Today's video | H.264, H.265 (HEVC, also interlaced), AV1, VP8, VP9 |
| Editing and playback | ProRes, DNxHD and DNxHR, CineForm, Notch LC, HAP, DXV 3 (Normal and High Quality, with and without transparency), QuickTime Animation, DV, FFV1, HuffYUV, Ut Video, MagicYUV, JPEG 2000, Motion JPEG, uncompressed |
| Broadcast and discs | MPEG-1, MPEG-2, VC-1 |
| Older video | DivX, Xvid and MPEG-4, WMV 9, Flash (also VP6), H.263, Theora, Cinepak |
| Sound | AAC, MP3, MP2, Opus, Vorbis, FLAC, Apple Lossless, Dolby Digital (AC-3 and E-AC-3), DTS, TrueHD, Windows Media, WavPack, True Audio, WAV, AIFF |

- **H.264 and H.265 work on every computer:** where the video chip can't read them, StageWall decodes them itself.
- **HE-AAC v2** (radio at very low rates) is read in mono.
- **Windows Media Audio Professional, Lossless and Voice** are only read on Windows.
- **RealVideo, Sorenson Video 1 and 3 (old QuickTime) and Speex sound can't be read.** Convert those to H.264, ProRes, HAP or WAV first.
- **DivX 3 and Windows Media Video 7 and 8** are only read on Windows, by Windows' own decoder.
- **Of Dolby Atmos and DTS-HD sound**, StageWall takes the ordinary surround sound that is in the same file.
- **The graphics card helps** to write the HAP pictures. For each longer video StageWall first measures whether that is quicker on this computer. While a show plays, the card is left to the show. The log in the crash report tells how long each step took.

### Showing an NDI source

StageWall receives NDI itself. It uses the NDI software already on the computer, so install the free [NDI Tools](https://ndi.video/tools/) once **on every computer that shows the source**: each display computer, and Production to see it in the preview. No NDI program has to run.

1. Select the screen and set its content to **Live input (camera, capture card, NDI)**.
2. Under **Input**, choose the source from **NDI sources on the network**.

Good to know:
- Every display computer receives the source directly from the network, not through Production, and goes on when Production closes.
- Sources that keep transparency (a lower third, for example) show what is behind the screen's content.
- The sources of all scenarios are connected ahead of time, up to four per display computer, so they are there at Go.
- If a source stops, its last picture stays on the screen, and it comes back by itself. **Prepare Show** says which sources send nothing.
- The picture comes without sound. Send the sound to your mixer directly.
- NDI is live: display computers don't show it frame-locked to each other. For content that must match across screens, play files.
- One full-HD source at 60 fps needs roughly 150 Mbit/s, 4K about 250 to 400. Use a wired 1 Gb/s network or faster.
- The source must be in the same network (or set up in NDI Access Manager). On a Mac, allow **Local Network** when macOS asks.

NDI® is a registered trademark of Vizrt NDI AB. More about NDI: [ndi.video](https://ndi.video/).

### Web pages and live streams

Set a screen's content, or a layer, to **Live input**, and under **Input** choose **Web page** or **Live stream (RTMP or SRT)**. The line below says whether a picture comes in, or why not.

- **Web page:** type its address and the size it is drawn at (1920 × 1080 at first). Each computer that shows it opens the page itself, so each one needs the internet connection. The page is seen as a visitor sees it: you can't click in it or sign in, it has no sound, and it can't reach StageWall, files, the camera or the screen. If it can't be loaded, the layer shows nothing and tries again every 5 seconds.
- **Stream from an address:** `rtmp://server/app/key` or `srt://host:port`, with `?streamid=…` and `&latency=…` (milliseconds, 200 at first) if needed. `srt://:9000` waits for a sender on that port. Each computer that shows it connects by itself.
- **An encoder or phone sends it here:** choose this and give the stream a name. The encoder, OBS or a streaming app on a phone then sends to `rtmp://<Production's address>/live` with that name as the stream key. Display computers take it from Production, so this picture stops if Production closes.
- **Formats:** H.264 on every computer. H.265 and AV1 only where the computer can decode them live. The picture comes without sound. SRT with a passphrase isn't supported: use it inside your own network.
- There is no password: everyone on the local network can send a stream while the show uses one. Addresses from outside it are refused.
- Live pictures aren't frame-locked between display computers.

### Pictures from and to other programs (Spout and Syphon)

Programs on the same computer can share their picture directly: with **Spout** on Windows and **Syphon** on a Mac. Resolume, TouchDesigner, OBS (with its plugin), Notch, MadMapper and many others do. Nothing has to be installed for StageWall.

- **Show another program's picture:** set a screen's content to **Live input**, and under **Input** choose the program from **Other programs on this computer**. Transparency is kept. A display computer takes the picture from the program with that name on that computer.
- **Give yours to another program:** File → **Preferences** → **NDI and Spout Output** (on a Mac **NDI and Syphon Output**), add an output, and choose **Spout** or **Syphon** instead of NDI. The composition or one LED screen, up to 60 pictures a second.
- On a Windows PC with two graphics chips, both programs have to use the same one: Windows Settings → System → Display → Graphics.

### Slides (PDF, PowerPoint and Keynote)

Add a **PDF**, **PowerPoint** or **Keynote** file (.pdf, .pptx, .ppt, .ppsx, .pps, .odp, .key) like any other media: drag it onto a screen in the 3D view, double-click the screen, or use **Load media** in the inspector. It becomes one layer on top of the screen's content.

Change slides with **← →**, **Page Up / Page Down** (most presenter clickers), the **‹ 3 / 24 ›** buttons by the play button, the layer's own buttons in the inspector, or show control. While slides are on the outputs, **Shift + ← →** moves the timeline.

**PowerPoint files play inside StageWall. PowerPoint doesn't have to be installed.** StageWall draws the slides itself. Every display computer plays the file itself, and all of them stay on the same step.

- **The animations and transitions in the file play as they are written there**: what moves, from where, how long, and whether it waits for a click or starts by itself. That goes for .pptx, .ppsx and .key files. Text that comes letter by letter, word by word or line by line plays that way too. Each thing on a slide is drawn once and then moved by the graphics card.
- **→ goes to the next click**, as in PowerPoint. Slides with a time go on by themselves.
- **It shows at once on Go.** Every computer opens the presentations of the coming scenarios ahead of time and keeps them waiting at slide 1. How many depends on its memory: about 2 with 8 GB, 5 with 16 GB, 8 with 32 GB. The layer says **Ready** in the inspector.
- **Videos and sounds** in the slides are played by StageWall, from the display computers, with their volume control. A video starts when its slide has come in, or at its click. Everything StageWall can read plays, also **see-through videos** (ProRes 4444 and 4444 XQ, HEVC with alpha, HAP Alpha, Notch LC, QuickTime Animation). Each computer makes them ready once, when the file is opened (HAP videos play as they are). That takes a while for long videos, so open the presentation before the show. They take up as much room as other converted videos, and are removed when no presentation used them for a month. A video that was trimmed in PowerPoint or Keynote plays only the part that was kept, and stays on the last picture of it. Animated pictures (GIF, PNG, WebP, AVIF) move on the slide.
- **Not everything looks exactly the same as in PowerPoint.** 3D and special transitions (such as Curtains, Vortex or Origami) are StageWall's own drawing of them, close but not the same picture by picture, and links don't work. A font saved inside the file is used if it isn't packed; otherwise install it on each computer. Something that PowerPoint shows when a button on the slide is clicked (a trigger) comes with the next clicks, after those of the slide. Old .ppt files and OpenDocument .odp files are read by StageWall itself, with their animations and slide changes. A picture on a slide that can't be read is left out, and the layer says which slide. Install the presentation's fonts on every display computer. Go through each file once before the show.
- **When it must be exactly PowerPoint:** set **Play with** on the layer to **PowerPoint**. The real program then plays the file on every display computer that has it, and sends its live picture to those that don't. Its sound comes straight from that computer, not through StageWall's volume; if main and backup both run it, open only one at the mixer. PowerPoint must be activated, and on a Mac StageWall needs **Screen Recording** and **Automation** in System Settings ▸ Privacy & Security.

**Keynote files play inside StageWall too, on Windows and Mac. Keynote doesn't have to be installed.** The .key file stays a Keynote file: it is kept in the project's `keynote` folder, sent to the display computers as it is, and opened there by StageWall itself.

- Backgrounds, text and bullets, shapes, pictures, tables, charts, videos and sounds, builds (also bullet by bullet) and transitions are taken over. It works with files from Keynote 2013 and later.
- **Not everything looks exactly the same as in Keynote.** Magic Move, builds and actions (move, rotate, scale, opacity) play. Particle effects such as Confetti or Sparkle become a fade, 3D charts and moving backgrounds stand flat or still. The layer says in the inspector what is different in your file.
- **Fonts:** Mac fonts such as Helvetica Neue and SF Pro aren't on Windows; StageWall takes the nearest one and names the missing fonts in the inspector. Install the fonts on every display computer, or use one that all of them have.
- **When it must be exactly Keynote:** set **Play with** on the layer to **Keynote**. A Mac on the show network with Keynote and StageWall Display then plays the file and sends its live picture to the others.
- A Keynote file that is a folder: save it as a single file first (**File ▸ Advanced ▸ Change File Type**).

- **Go** starts a scenario's slides at the first one.
- **PDF files** need no other program. Pages fade into each other: set **Fade between pages (seconds)** on the layer (0.5 to start with, 0 = at once). Their pages are saved as pictures beside the file, all displays get all of them, and pages can change by themselves every few seconds.
- The files are kept in the project's `pdf`, `ppt` and `keynote` folders.
- An export for StageWall Previz has a PDF's current page as a picture. PowerPoint layers are left out.

### Scenarios

- **Duplicate a scenario:** right-click its name and choose **Duplicate**. The copy has the same content, media, layers, mappings and sounds, comes right after it and opens for editing, so you can type its name. The numbers of the scenarios after it go up by one. A timecode isn't copied.
- **Change the order:** drag a scenario by its name to another place in the list, or press Alt + ↑ / ↓ on it. What plays goes on. The scenario's number, for keys 1–9 and show control (`/go/2`), follows its place.
- **Go** (or a scenario's number key, 1–9) plays a scenario from its start on everything: the outputs, the display computers and Production's own view. The playing scenario shows as a solid blue row with ▶.
- **Clicking another scenario's name** opens it for editing while the show keeps running. Production's view and timeline show the scenario you clicked, while the outputs and display computers keep playing the one you pressed Go on. Your edits reach the outputs when you press Go on that scenario.
- **Add** makes a new scenario that starts black: the same screens in the same places, with no media or audio yet.
- **Add** while the show plays works the same way: the new scenario opens for editing, and the playing one keeps running without a blank frame.
- While you edit, the **play button** pauses and resumes the playing scenario, and **Go** on another scenario puts that one on the outputs; you keep editing. Clicking the playing scenario's name brings you back to it.

### Show Lock

Press **Show Lock** at the top (or Cmd/Ctrl+Shift+L) before a show, so nothing is edited by mistake.

- **Blocked:** everything that changes the show or its setup: screens, layers, scenarios, the timeline, Wall Patch, Undo, opening or starting a project, and removing, restarting or shutting down a display computer.
- **Still works:** Go, play and pause, keys 1–9 and space, slides, volumes and mute, show control and timecode, Remote control, and Save.
- You can still click a scenario's name to look at it. Press **Locked** to unlock; it asks first, or for the PIN when the role is Operator. The lock stays on when Production is closed and opened again.

### User role: Admin and Operator

Production starts as **Admin**, who can do everything. For a show run by somebody else, choose **File ▸ Preferences ▸ User Role**, set a PIN of 4 to 8 digits and change to **Operator**. The show is then locked, also after a restart, and only the PIN unlocks it or changes the role back to Admin. After 5 wrong tries it waits 30 seconds.

The PIN protects against mistakes, not against somebody with full access to the computer.

**Forgot the PIN?** When you set a PIN, Production shows a **recovery code** once: write it down and keep it away from the operator. Press **Forgot PIN?** where the PIN is asked and type the code. That removes the PIN, makes you Admin again and lets you set a new one; the show isn't touched. As Admin, **New recovery code** replaces a lost code.

Without the code, close Production and start it once with `--reset-pin`:

- **Windows:** right-click the StageWall Production shortcut ▸ Properties, add a space and `--reset-pin` at the end of Target after the quote, open it once, then remove it again.
- **Mac:** `open -a "StageWall Production" --args --reset-pin` in Terminal.

### Phone remote

**File ▸ Preferences ▸ Phone Remote** shows a QR code. Scan it with a phone or tablet on the same network and you get Go for every scenario, play and pause, previous and next, blackout (hold the button), volume, and slides. Only devices with that address can use it. **New address** shuts out the ones that have the old one. (Show control over the network is separate, has no password, and is off until you switch it on.)

### NDI output

**File ▸ Preferences ▸ NDI and Spout Output** (on a Mac **NDI and Syphon Output**) sends the composition, or one LED screen, to other programs on the network as an NDI source: up to 4 of them, up to 3840 pixels wide and 60 pictures a second. It is sent by the Production computer, which needs the free NDI Tools or NDI Runtime from [ndi.video](https://ndi.video), and Production has to stay open. The picture only, without sound.

NDI® is a registered trademark of Vizrt NDI AB. More about NDI: [ndi.video](https://ndi.video/).

### Wall Patch

Click **Wall Patch** in the top bar to open it in its own window. Like every window StageWall opens, except the outputs, it stays in front of the main window; move it aside, or to another monitor. The **3D stage shows the Composition**: each LED screen shows its own real-size area of it. The **outputs** are what goes to your devices.

- **Screens (outputs):** add as many as you need with **+ Screen**. Each one has:
  - its own resolution;
  - a **Device**: *Disabled*, or a display of a display computer;
  - colour controls;
  - **Identify**, which shows the screen's name on its output.
- **Slices:** add slices with **+ Slice**. You can rename (double-click), duplicate, reorder, enable or delete them.
  - **Composition** tab: every LED screen at its real pixel size, arranged as the stage is seen from the front, without overlaps. The composition sizes itself to fit; type a size to set it yourself, and **Fit to screens** goes back to auto. A slice made for an LED screen covers exactly that screen's pixels and follows it, and **Snap to LED screen** puts it back.
  - The switch at the top of the Composition tab says what dragging moves. With **LED screens** on, you drag screens around the composition; **Auto-arrange screens** puts them back. With **Slices** on, you move and resize slices.
  - **Output Transformation** tab: where each slice goes on its output. You can move, scale, rotate or flip it, or use *Edit points* for a corner-pin warp. Slices snap to the screen's corners, edges and middle, and to each other. The five buttons **↖ ↗ ● ↙ ↘** put a slice in a corner or in the middle. Hold **Shift** and drag a slice, or one of its corners, to make it larger or smaller at the same aspect ratio; it still snaps. **Match Composition size** gives a slice the width and height it has in the Composition tab; **Match Composition**, above the picture, does it for every slice on that output.
  - **Projector blend…** makes one picture of several projectors that overlap: choose the outputs, how many stand next to each other, and the overlap in pixels. Each output gets a slice with the right part of the picture and soft edges that add up to full light in the overlap. Adjust a side under **Soft edge**, and line up the corners with *Edit points*. Switch blending off in the projectors. Black areas look a little brighter in the overlap, because projectors can't show full black.
  - **Mask** (rectangle, ellipse or your own points), **soft edge** on each side, and **colour** controls for each slice.
- **Several slices:** hold **Ctrl** (**⌘** on a Mac) and click slices, on the picture or in the list. Drag one of them to move them all, or a corner or side of the frame around them to resize them all; hold **Shift** to keep the shape. A change on the right, the arrow keys, Delete and Cmd/Ctrl+D go to all of them. Click one alone to end it.
- **Keys** (click the canvas first): arrows nudge by 1 px, Shift+arrows by 10 px. Cmd/Ctrl+D duplicates, Delete removes, Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z undo and redo.
- **Presets:** save the whole output setup by name and load it later.
- **Stage Report (PDF)**, at the bottom of the left panel and in **File ▸ Export Stage Report…**, is one document for a client or a rigging crew: a picture of the stage, every screen's size, panels, pixels, position, weight and power, drawings to scale from the front and from above, and the pixel map of every output. Weight and power come from **Weight & Power** (below), or are **estimates** for typical panels (30 kg and 650 W maximum per m²), and the report says which. Rigging, frames and cables are never included: have a qualified person check everything before rigging. In StageWall Previz it opens in a new tab with the browser's print window (choose **Save as PDF**), without pixel maps.
- **File ▸ Weight & Power…** opens a window of its own for the real weight, maximum and average power of one panel. You type them once for each panel size and pitch: they are saved on this computer and fill themselves in in every show with that panel, for the totals, the inspector and the Stage Report. A copy goes with the show, so it gives the same figures on another computer and in StageWall Previz. If you correct a panel later, older shows keep their figures until you press **Update to My Panels**. **Export** and **Import** move the list to another computer.
- **File ▸ Export Pixel Maps** saves a picture of each output at its resolution, showing every slice with its size, position and the part of the composition it shows, plus **Slices.csv** with every slice's numbers: what you need to set up LED processors.
- **Full resolution:** display computers draw each output at its real pixel size, up to 16384 px, and draw only the part of the composition their outputs use, at exactly the detail they show. A very wide composition no longer loses sharpness.

---

## StageWall Previz

**[Open StageWall Previz](https://clintondue.github.io/3D-LED-Visualizer-web/)** · in StageWall Production: **Help ▸ Open the Web Version**

StageWall Previz is the design part of StageWall as a web page. Use it to plan a stage before the show, to work on a computer without StageWall Production, or to show a client the stage in 3D. There is nothing to install and no account. Your shows and media stay on your computer: they aren't uploaded.

### What you need

A computer with an up-to-date browser, such as Chrome, Edge, Firefox or Safari, and hardware acceleration turned on in its settings. If the 3D view doesn't start, try another browser or restart the computer.

### What you can do

- Build the stage from flat, curved, ribbon, column, floor, ceiling, arc and cylinder screens, import OBJ models, and add people for scale. The models, the people and the LED pixel look are the same in every scenario. Tick a model in the list on the left to show or hide it.
- Put pictures, videos, test patterns and layers on the screens, and add sound.
- Make scenarios with crossfades, and play them with **Go** or the keys 1–9.
- Look at the stage from front of house, wide, side or top, or move the camera freely.

### Previz or Production?

| | StageWall Previz | StageWall Production |
|---|---|---|
| Runs in | A browser | An app for Mac and Windows |
| 3D stage, screens, scenarios, layers, timeline | Yes | Yes |
| Media | What the browser can play, such as MP4 (H.264), WebM, PNG and JPG; no HAP | Nearly every format, converted to HAP, WAV and PNG |
| PDF, PowerPoint and Keynote | Only a PDF's current page, from a show exported by Production | Yes |
| Wall Patch and output windows | No | Yes |
| Display computers | No | Yes |
| Live inputs, NDI and show control | No | Yes |

For the show itself, use StageWall Production.

### Saving

Press **Save** to keep a show: with media it becomes one **.zip** with everything inside, of any size, without media a small **.json**. The browser remembers the stage by itself, but not its media, so save before you close the page.

### Moving shows between Previz and Production

- **From Production to StageWall Previz:** **File ▸ Export for StageWall Previz…** (Cmd/Ctrl+Shift+E) saves one **.zip** with the show and all its media. Open it in Previz with **Open** and everything is there, media included. A project's own .json also opens in Previz, but without its media: a .json never contains media files.
- **From StageWall Previz to Production:** save in Previz (a show with media saves as a .zip) and **Open** it in Production. Production makes a project folder for it and copies the media in.
- Screens, scenarios, media, models, timeline and audio come through both ways. The web version has no Wall Patch, but it keeps the Wall Patch in the file. Previz shows layers as Production does, with their opacity, blending, size, position, rotation, crop, mask, times, fades and keyframes. Extra audio tracks and audio channels are kept in the file, but Previz doesn't play them.

---

## Screen Deck

### StageWall Display

StageWall Display fills its main screen: black, with the StageWall logo and its **display number**. It also shows each screen's resolution, refresh rate and colour depth. On a scaled (Retina or high-DPI) screen it shows the scaled size and the real pixel count, and outputs use the real pixels. Press Esc to leave full screen.

- It sits in the **system tray** (Windows) or the **menu bar** (Mac). The icon's menu shows or hides its screen and quits it, and double-clicking the icon shows or hides the screen.
- **File ▸ Minimize** (Cmd/Ctrl+M), the window's minimize button and the tray's **Hide** put its screen out of the way without stopping it. The window moves beyond every monitor and keeps drawing, so its outputs keep every video frame. To bring it back, click its taskbar icon, use the tray menu, or open StageWall Display again.
- If it doesn't appear in Production's list (some networks block discovery), type the Director's IP address on its status screen.

### Controlling display computers from Production

In **Screen Deck** (top bar), each added display computer has a card showing:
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
- Switch **Audio on / Audio off** and set its **Volume**. Each display computer with audio on plays the show's audio and the sound of **all** its videos, also of screens it doesn't show, from its own sound output, in sync. If you hear a sound twice, mute it on the timeline or switch one display's audio off. The timeline's volume only changes the sound on the Production computer. **When StageWall Display runs on the same computer as Production, the sound comes from StageWall Display**, so it goes on when Production is closed; Production is silent meanwhile, and plays the sound itself again if that display stops or its audio is off. There, the timeline's volume and mute control the display's sound too.
- **Sound output:** choose which sound output of that computer the show plays on, such as an audio interface or an HDMI display. **None** keeps that computer silent. **Sound output of this computer** at the top is for Production itself, and **File ▸ Preferences ▸ Audio** shows all computers together. If the chosen output is unplugged, the sound goes to the computer's default output, and back when it returns.
- **Audio channels:** with an audio interface of more than 2 channels, press **Audio channels** above the timeline to send each track to its own outputs. The list shows StageWall Production and every display computer, each with its sound output: choose **Production** or **Display 1** and the sound plays only there, or **Every computer** (as it is at first). The channels are a pair such as 3–4, one channel (mono), or the file's own channels one to one. There you can also **add more audio tracks** to a scenario, for example music on 1–2 and a click on 3. A computer with fewer channels plays the track on 1–2.
- **Audio delay:** a time in milliseconds for each computer, to match the picture when LED processors show it later. One frame at 50 Hz is 20 ms.
- **Spare display computer:** press **Use as spare** on a display computer without outputs. It downloads all media of the show and waits. When a display computer that shows something disappears from the network, the spare opens its outputs after about 3 to 7 seconds, at the show's own time. Connect the spare's outputs to the backup inputs of your LED processors, and use a computer with at least as many outputs. Production has to be running. When the other computer is back, press **Give them back**.
- Use **Remote control**: see its screens as live video (up to 30 pictures a second) and use its mouse and keyboard. On a Windows display computer, ⌘ is sent as Ctrl.
- **Relaunch app**, **Restart computer** or **Shut down** it.
- **Clear unused media**: delete media files the current show doesn't use.
- **Update StageWall Display**, shown when the display computer runs a different build than Production. It downloads Production's build over the network (every file checked), restarts on it (its outputs are dark for a few seconds) and rejoins the show. The update is kept in StageWall Display's own data folder until you install a new StageWall Display by hand. A StageWall Display installed before build codes were added doesn't report its build and can't be updated this way; install the new one by hand once.

Only the Production a display computer is added to can control or update it. **Remove** lets a display computer go.

### Prepare Show

**File ▸ Prepare Show** gets everything ready and tells you when it is:

1. It converts the media that still needs it. Files whose conversion was cancelled or failed are tried once more.
2. It sends every display computer the media its outputs need. Each one looks on its disk again, fetches what is missing and opens every file.
3. It checks that each output is open on a connected display, the refresh rates, StageWall Display's build, free space, the graphics card's temperature and the NDI sources.

The window says **Ready for the show**, or lists what to fix with a button that takes you there. You can keep working, and nothing it does stops a show that is playing. Opening every file can't tell you how the content looks: play each scenario once as well.

### How the show reaches display computers

- Everything is sent automatically: the show, every edit, Go, play and pause, seeking and the clock.
- Each display computer downloads only the media its own outputs need. Files are identified by their content (SHA-256), checked after download and kept on its disk, so nothing downloads twice, even after a restart. They only receive HAP, WAV and PNG files, plus 3D models.
- **Large files come in pieces** over several connections at once. After a break in the network, or when one of the computers starts again, a transfer goes on where it stopped.
- **One copy on a shared computer:** when StageWall Display runs on the Production computer, it uses the project's own media files instead of copying them. If the project is on the same drive as the Display's storage, the files keep playing there even if you delete the project. On another drive, that drive has to stay connected.
- **New media is sent as soon as it is converted,** also while a show plays. A bar at the bottom of Production's window shows the percentage and the time left, first while the file is prepared (read once for its fingerprint), then while it is sent.
- **Preparing:** Production reads each media file once to give it its fingerprint, and remembers it. Opening the same project again reads only files that are new or changed.
- **A scenario plays as soon as its own files are ready.** The others are prepared and sent meanwhile. Press Go on one that isn't ready, and its files are prepared and sent next.
- **Go before the media is there:** a display computer keeps the picture it is showing, and changes to the scenario by itself as soon as its media has arrived, at the right point in time. Production says so.
- When the show changes (a new scenario or a setting), display computers keep playing the videos they already have; only new media is loaded.
- **If Production closes, is minimized or its network cable comes out,** display computers keep playing on their own clock: the scenario loops or moves to the next one as set, and videos are held to that clock, so a main and a backup display computer stay together. When Production opens again with the same project, it first loads its own media. It then lines up on the exact frame the display computers are playing and takes charge without a jump. Clicking around while it starts doesn't interrupt this; pressing play, pause or Go puts you in charge right away.
- **If a display computer restarts while Production is away,** it plays its last show by itself after a few seconds, at the place where the show would be now. It does so for an hour after it last ran; after that it waits with the StageWall logo, so a wall doesn't start by surprise the next morning. If another display computer still plays the same project, it follows that one instead, at any hour: the same scenario, time, pause and blackout. For this, StageWall Display must start with the computer (**Start at Login**). A display removed in Screen Deck forgets the show
- **StageWall Display on the Production computer** is added by itself and drives that computer's own monitors like any display computer. Production doesn't start it unless you switch on **File ▸ Start StageWall Display with Production**.
- **Smooth sync:** a display computer that drifts from Production's clock catches up by playing up to 8% faster or slower, which you can't see, instead of jumping. Only when you seek, press Go, or it is more than a second off does it jump to the right frame.
- **Outputs in step:** when a display computer has several outputs, all outputs are drawn together and change picture together; every output shows a frame before the next one is drawn, and the next one is only drawn between two refreshes, so its outputs carry the same frame. Set the displays to the same refresh rate: the slowest one sets the pace. For seams that are exact to the refresh, lock the displays together as well (NVIDIA Mosaic, or a sync card).
- **Same video frame on every display computer:** with two or more display computers, Screen Deck says how far apart their refreshes are. When they are locked with sync cards (genlock), tick **Same video frame on every display computer**: all of them then choose the same frame for the same refresh. StageWall can't lock the refreshes itself; that takes graphics cards with a sync connector.
- **Preloading:** the videos of the scenarios that aren't playing wait, paused, on their first frame, so Go starts them at once with no black or frozen frame.
- **Straight to the outputs:** when the outputs of a display computer show only HAP video (and black), the video goes from the file to each output in one step. As soon as there is a layer, a mask, a soft edge, a corner pin, a colour change or a fade, that computer draws the usual way and changes back by itself; the picture is the same. If the usual way drops fewer frames on a computer, it stays with that.
- **Only the part you see:** a display computer prepares only the parts of a HAP video that its own outputs show. The file is still stored and read as a whole.
- **Read ahead:** HAP is read half a second ahead in the background, so a disk that is busy for a moment doesn't stop the picture.
- **One clip on several screens** is read and unpacked once for all of them.
- **Only what changed is drawn:** a small logo that moves over a picture redraws only its own place.
- **Ash View** (the 3D view of your stage) is drawn only when something in it changes. While you move the view it is drawn coarser and at most 30 times a second, and it is sharp again as soon as it rests. While a display computer is connected it also uses a lower resolution. What the display computers show doesn't change.
- **The 3D preview pauses by itself** when StageWall Display runs on the same computer and drops frames. Production says so, and tries again after 30 seconds. Moving the view still shows the stage of that moment.

### Health and safety nets

- **Health:** each display computer's card shows its frame rate and dropped video frames next to its sync. Production warns as soon as a display computer drops off the network, falls more than half a second out of sync, plays below 24 frames a second, drops many frames, or its graphics card reaches 85 °C. The card is marked red, and the **Screen Deck** button shows ⚠ with the count.
- **Watchdog:** if StageWall Display's page crashes, or stops responding for 8 seconds, it restarts by itself and rejoins the show.
- **Crash logs:** both apps keep a log of crashes and errors on the computer. After a crash, Production offers to save a report; a display computer only writes its log, so nothing appears on stage. See [Sending a crash report](#sending-a-crash-report).
- **Start at Login:** StageWall Display's File menu can start it when you log in (Mac and Windows), for unattended display computers.
- **Backup Production:** a second Production can stand by for the main one, on another computer on the same network. It takes over only when it still sees the display computers: if its own network or the switch is down, it stands by. See [If the main computer fails](#if-the-main-computer-fails).

### If the main computer fails

**The Production computer** can have a backup:

1. Install StageWall Production, the same version, on a second computer on the same network.
2. There, open **Screen Deck** and set **Backup for** to the main Production.
3. On the main Production, press **Allow** in the bar that asks whether this backup may have a copy of the show. It asks once. After **Don't Allow** it doesn't ask again until Production is restarted.
4. Leave **Keep the same show here** on. The backup copies the main one's project with all its media into a folder of its own, **Name (backup)**, and follows every change. The line below says when it was last checked.

The display computers don't stop when Production does. When the main Production hasn't answered for about 3 seconds, the backup takes them over at the frame they are playing, and you go on from there. It stays in charge, also after a restart and when the main one is back.

To give the show back: on the backup, set **Backup for** to **Off**, **Remove** the display computers, and add them on the main Production. Then choose **Backup for** again. What you changed on the backup meanwhile isn't sent to the main one; it's in the backup's **File ▸ Restore a Previous Version**.

- Outputs, displays and scenarios come along. Settings of the computer itself don't: show control ports, timecode input, sound output and the phone remote. Set those on the backup too.
- MIDI, OSC and timecode have to reach both computers.
- If a display computer has a show network password, the backup asks for it once in Screen Deck. Without it, the backup can't take that one over.
- The first copy of a big show takes a while. Wait until the backup says it has the same show.

**A display computer** can have a spare: see **Spare display computer** under [Screen Deck](#screen-deck). Its outputs go to the backup inputs of your LED processors.

Try both before every show: pull the network cable of the main computer while something plays.

### Hardware Test

**Help ▸ Hardware Test** measures the show that is playing, for 1 minute up to 24 hours, on this computer's outputs and on every display computer: frames shown, frames dropped, sync, and the graphics card's load and temperature. It says **Smooth**, **Small stutters** or **Not smooth** for each computer. It changes nothing in the show.

**Save Report** writes a text file with the results and the computers' processor, memory, graphics card and displays. It has no names, addresses or content of the show, except the scenario names and the video sizes.

### System refresh rate

At the top of Screen Deck (60 Hz by default). Choosing a rate reads every display's refresh rate, on Production and on every display computer, and lists any that differ. **Check displays** opens the list at any time. Tick the displays to change and press **Change**; on Windows this uses the display settings, on a Mac its display modes. Each row shows the new rate, or the reason the system gave if it didn't change. The change stays after a restart.

### Network

- **Ports:** 47810 TCP on Production, 47812 TCP on each display computer, 47811 UDP for discovery, and for show control 47815 TCP (HTTP) and 47816 UDP (OSC) on Production, plus 6454 UDP for Art-Net timecode or a lighting desk over Art-Net, 5568 UDP for one over sACN, and 1935 TCP for streams that an encoder sends to Production. Each of these is only open while it is used.
- Production only answers computers on the local network (private address ranges, or the same subnet as one of its network ports, such as a 2.x.x.x show network).
- **Who may command a display computer:** only the Production that it is added to. Every command, update and remote control is signed with that Production's own key, so another computer can't copy it. This needs 1.4.1 on both; until a display computer is updated, keep it on a private, wired show network.
- **Show network password:** on a display computer, **File ▸ Show Network Password** sets one. A Production then has to type it once to add that display computer, and a wrong one is refused. The Production it's already added to stays connected. Set one on every show with other people on the network: **without a password, any StageWall Production on the network can add a display computer that is free or whose Production is off.** One that is in use can't be taken.
- After the update to 1.4.1, a display computer with a password asks for it once more: press **Password…** on its card in Screen Deck.
- **Who gets the show and its media:** only display computers that this Production added, by their network address, and backups you allowed. Other computers and websites are refused. Addresses can be faked by somebody who knows how, so keep strangers off the show network.
- **Copied computers:** if you copy the disk of a display computer to another one, the copy gives itself a new id at its first start. Add it in Screen Deck like a new one. (Computers copied before this version: on the copy, close StageWall Display, delete `stagewall-net.json` in its settings folder and open it again.)
- Show and media travel without encryption. Use a network of your own, not a public one.

### Show control (OSC, HTTP, MIDI)

Other systems can run the show: Stream Deck with Companion, QLab, a lighting desk, or a script. **File ▸ Preferences ▸ Show Control** in Production lists the commands and this computer's address.

**Switch it on first:** tick **Allow control over the network (HTTP and OSC)** there. It is off until you do, also after an update from 1.4.1 or earlier. There is no password: while it is on, every computer on the network can control the show, so use a network of your own. MIDI, timecode and the phone remote don't need it.

Over HTTP, volume and brightness are always 0–100 (`/volume/1` is 1%). Over OSC they are 0–1.

| | HTTP (port 47815) | OSC (UDP port 47816) |
|---|---|---|
| Go scenario 3 (or by name) | `/go/3`, `/go/Intro` | `/stagewall/go 3` |
| Next / previous scenario | `/next`, `/prev` | `/stagewall/next`, `/stagewall/prev` |
| Play, pause, toggle | `/play`, `/pause`, `/toggle` | `/stagewall/play`, `/stagewall/pause`, `/stagewall/toggle` |
| Slides: next, previous, first, last, or a page | `/slides/next`, `/slides/prev`, `/slides/first`, `/slides/last`, `/slides/5` | `/stagewall/slides/next`, `/stagewall/slides/prev`, `/stagewall/slides 5` |
| Production's volume | `/volume/80` | `/stagewall/volume 0.8` |
| A display computer's volume | `/display/2/volume/60` | `/stagewall/display/2/volume 0.6` |
| A display computer's audio on / off | `/display/2/audio/on`, `/display/2/audio/off`, `/display/2/audio/toggle` | `/stagewall/display/2/audio 1` (or `0`), or for a button `/stagewall/display/2/audio/on`, `…/audio/off`, `…/audio/toggle` |
| Blackout on / off (optional fade in seconds) | `/blackout/on`, `/blackout/off`, `/blackout/toggle`, `/blackout/on/2.5` | `/stagewall/blackout 1` (or `0`), `/stagewall/blackout 1 2.5`; for a button `/stagewall/blackout/on`, `…/off`, `…/toggle` |
| Master brightness of every output (optional fade) | `/master/60`, `/master/60/2` | `/stagewall/master 0.6`, `/stagewall/master 0.6 2` |
| What's playing, blackout, master, and each display computer's audio and volume (JSON) | `/status` | |

Show control and MIDI timecode also work while Production is **minimized** or behind other windows. Minimized, Production normally lets the display computers play on their own clock; the first play, pause, Go or moving timecode takes the clock back from where the displays are, so nothing jumps, and the window stays minimized. On a Mac, Production keeps App Nap from slowing it down so commands and timecode are handled on time.

**Blackout and master brightness** act on every output: Production's own and every display computer's. They fade over the time you send, or over **Blackout and master fade when no time is sent** in Show Control (0 s at first). Blackout off returns to the master level, not necessarily full. While the outputs are dimmed or black, a red bar at the top of Production says so; click it to bring them back to full. Production keeps the setting when it restarts, so a blacked-out show doesn't light up by surprise, and a display computer that restarts gets it again.

The display number is the one Production gives a display computer when you add it (Display 2). Audio on / off does the same as that display's **Audio on / Audio off** button. Use `/stagewall/display/2/audio` with 1 or 0 from a control that holds its state (a toggle or a cue). Use the `…/audio/on`, `…/audio/off` and `…/audio/toggle` addresses from a button: they act on the press and ignore the release.

**MIDI** (any MIDI input on the Production computer): **Program Change** 1 starts scenario 1, 2 starts scenario 2 and so on, and **Control Change 7** sets the volume.

**Lighting desk (DMX over Art-Net or sACN):** tick **Let a lighting desk control the show** in Show Control, and choose the protocol, the universe and the start address. Five channels from there:

| Channel | What it does |
|---|---|
| 1 | Scenario: 1 starts scenario 1, 2 starts scenario 2 …; 0 does nothing |
| 2 | Below 128 pause, 128 and up play |
| 3 | Brightness of every output, 0–255 |
| 4 | 128 and up: blackout |
| 5 | Volume, 0–255 |

Only a channel that changes does something, so a desk that starts with everything at 0 doesn't make the wall black. Universe 0 is Art-Net's first one; sACN begins at 1. If the desk goes away, everything stays as it is. The switch for HTTP and OSC isn't needed.

**Recommended app: Show Captain.** A show-control app for Windows and Mac, with a cue list, a timeline and a page of buttons and faders, all following one master clock. Add an OSC or HTTP command from the table above to a cue, a marker or a button, and send it to the Production computer's address. It can also send the MIDI and Art-Net timecode that StageWall follows.

Download: **[github.com/vx-edgar/ShowCaptain](https://github.com/vx-edgar/ShowCaptain)**

#### Timecode (LTC, MIDI and Art-Net)

Production follows **MIDI timecode** (MTC), **Art-Net timecode** and **LTC** (timecode as sound, on any audio input), at 23.976, 24, 25, 29.97, 29.97 drop-frame and 30 frames per second.

The **Timecode** button by the play button opens **Timecode routing**, where each scenario gets a start timecode:

1. Choose where the timecode comes from (below).
2. Type a start for each scenario (`01:00:00:00`, or just `01000000`), or press **Now** to use the timecode coming in. Leave a scenario empty to keep it off the timecode.
3. Switch on **Follow timecode**.

When the timecode reaches a start, that scenario goes to the outputs and display computers, at the exact place in it, also after a jump. **If the timecode stops or is lost, the show keeps playing** on its own clock, and follows again as soon as the timecode is back. A looping scenario repeats until the next start; one that plays once stops at its end. Pressing **Go** on another scenario overrides the timecode until it reaches the next start. The start times are saved in the project; the source and Follow are kept on this computer.

Production sends the change to the next scenario a moment ahead of its timecode, and every display computer makes it at that moment by the shared clock. The LED processors and the wall need time too: to make up for that, set **Switch scenarios earlier by** in Show Control (0 to 400 ms).

While **Follow timecode** is on, the **timecode reader** shows in the middle of the bottom bar: the incoming timecode in green, or in orange when it stops, and then the scenario's own time. With Follow off, it is hidden.

| Source | How it comes in |
|---|---|
| **MIDI timecode** | Any MIDI input on the Production computer |
| **Art-Net timecode** | UDP port 6454, from any computer on the show network, or this one (Show Captain sends it as broadcast). The port is only open while Art-Net is chosen |
| **LTC** | Any audio input, left or right channel; the bar shows its level. On a Mac, allow the **Microphone** the first time: macOS counts every audio input as one |

MIDI and Art-Net timecode send the same rate code for 30 and 29.97 non-drop, and for 24 and 23.976, so set **Timecode rate** in Show Control to what the sender runs at (the default is 24 / 25 / 30 fps, exact). StageWall times the incoming timecode, and after about 20 seconds Show Control warns if the choice looks wrong; it never changes the rate by itself. LTC measures its rate, so it needs no choice.

The scenario that starts by itself when the playing one ends is marked **NEXT** in the scenario list.

---

## Troubleshooting

**Playback is slow on a Windows laptop** (ASUS ROG and other laptops with two graphics chips)
- In **Settings ▸ System ▸ Display ▸ Graphics**, add StageWall Production and StageWall Display and choose **High performance**.
- On an ASUS ROG laptop, set **GPU Mode** in Armoury Crate to **Standard** or **Ultimate**, not Eco, and run on the charger: on battery, Windows slows the graphics card down.
- Update the graphics driver.
- Install the newest StageWall (see [Updates](#updates)).
- **Help ▸ Graphics Info** shows which graphics chip StageWall uses. If it's drawing without the graphics card, StageWall shows a warning at the top of the window.

**Files can't be dragged onto a screen (Windows)**
- Windows blocks dragging from Explorer into a program that runs as administrator. Close StageWall Production and start it from its normal shortcut. If it still happens, open the shortcut's **Properties ▸ Compatibility** and untick **Run this program as an administrator**.
- Double-clicking a screen in the 3D view to load media works either way.

**A display computer doesn't appear in Production**
- Both computers must be on the same network, and the network must be **Private** on Windows.
- Allow the app on the network: Local Network on a Mac, Firewall (Private networks) on Windows.
- Type the Director's IP address on StageWall Display's status screen.

**macOS says the app can't be opened**
Use **Open Anyway** (macOS 15 and later) or right-click ▸ **Open** (macOS 13 to 14), as described in [Install](#mac).

**Windows says "Windows protected your PC"**
Click **More info** ▸ **Run anyway**.

### Updates

- **Help ▸ Check for Updates** looks for a newer release, downloads the installer for your computer and checks it. You then choose **Install Now**, **When I Close StageWall** or **Not Now**. Your project is saved first, and a copy of it is kept.
- Production also looks by itself, a minute after it starts and every 6 hours. **Later** means that it doesn't ask about that version again. To switch it off, untick **Help ▸ Check for Updates Automatically**.
- **Never during a show:** while something plays on an output, or the show is locked, StageWall doesn't look for, offer or install updates, for display computers either.
- **Help ▸ Go Back to a Previous Version** lists the earlier releases that are still on the downloads page and installs the one you choose. Your projects stay. A show saved by the newer version opens in the earlier one, without what that version doesn't have; the show as the earlier version left it is in **File ▸ Restore a Previous Version**. Without internet, it lists the installers that are still in your Downloads folder. On a Mac, versions before 1.4.1 open as a disk image: drag StageWall Production onto Applications and choose **Replace**.
- Then bring the display computers to the same build with **Update StageWall Display** in Screen Deck.

### Sending a crash report

1. In StageWall Production or StageWall Display, choose **Help ▸ Save Crash Report…** On a display computer it's also in the StageWall Display menu in the menu bar (Mac) or system tray (Windows).
2. Save the .zip, and send it with a line about what you were doing when it happened.

The report holds the app's version, the computer's system, graphics card and displays, StageWall's log (which can name files and network addresses), and the last crash files. A crash file is a small copy of the app's memory at that moment, so it can hold pieces of the show. StageWall never sends anything by itself. If a display computer crashed, save the report on that computer.

---

## Tests

`node tests/run.js` runs the quick tests (show control, timecode, blackout, the page) in about a minute, with plain Node 22 and no packages. `node tests/run.js --app` also runs StageWall Production and StageWall Display for real and checks every command and both timecodes with Production's window open and minimized (Linux, Xvfb, openbox, xdotool, `ELECTRON=…`). The compatibility tests use Show Captain's own sending code. GitHub runs them all on every push. See `tests/README.md`.

## Build the installers yourself

To sign the installers with your own certificates, see [SIGNING.md](SIGNING.md).

### In the cloud (GitHub Actions)

The workflow `.github/workflows/build-macos.yml` runs on GitHub's computers when you push a new version to `main`, or when you start it by hand (**Actions ▸ Build installers ▸ Run workflow**). It builds every installer: StageWall Production and StageWall Display for Mac (Apple silicon and Intel, .pkg and .dmg each) and for Windows (Setup.exe). Download them from **Actions ▸ latest run ▸ Artifacts**: StageWall-Windows, StageWall-Mac-Intel and StageWall-Mac-AppleSilicon. When the version number in `chromium/package.json` is new, the same run also publishes a Release named after it (such as `v1.4.1`) with all the installers in the public repository [StageWall-Downloads](https://github.com/clintondue/StageWall-Downloads), which is what **Check for Updates** looks at. Keep at least the version before it there too: **Go Back to a Previous Version** offers only what is on that page. Pushes with the same version number don't change the release. Publishing needs the repository secret `DOWNLOADS_TOKEN`: a fine-grained token for StageWall-Downloads with **Contents: Read and write**. The run also puts the downloads page (`downloads/README.md`) and the manual (made from this README by `downloads/manual.py`) there.

### On a Mac

| Double-click | Builds |
|---|---|
| `Make Installer.command` | StageWall Production for Mac (.pkg with both apps, and .dmg, in `build/`) |
| `Make Display Installer.command` | StageWall Display for Mac (in `build-display/`) |
| `Make Windows App.command` | StageWall Production and StageWall Display for Windows (Setup.exe and a portable .zip of each, in `build-windows/`) |

The first time, right-click the file ▸ **Open**. The Windows build needs NSIS, Node.js, cabextract and mingw-w64 (`brew install makensis node cabextract mingw-w64`); the Mac build needs Apple's Command Line Tools (`xcode-select --install`). From Terminal, `./build.sh` and `./build-windows.sh` do the same, with `ROLE=display` for StageWall Display.

### Updating the page from the web version

The app's page is `LEDVisualizer/Web/index.html`, built from the same page as StageWall Previz. StageWall Production adds Wall Patch and the display-computer features, and works offline: the web version's CDN links are replaced with local copies.

| Web version | StageWall Production |
|---|---|
| Google Fonts stylesheet link | `vendor/fonts/fonts.css` |

### Testing on real hardware

The automatic tests can't measure real playback or the Mac- and Windows-only parts. [TESTING.md](TESTING.md) is the checklist to run on a Mac and a Windows PC before a release.

### Project layout

```
chromium/                      App shell (Electron), the same for Mac and Windows
  main.js                      Windows, menus, tray, StageWall Display mode
  pair.js                      Signed requests: who may command a display computer
  transfer.js                  Downloads between computers: checked, and tried again when they are cut
  licences.js                  Help ▸ Licences
  update.js                    Updates, and going back to an earlier version
  demo/                        The demo show and its media (StageWall Production only)
  crashlog.js                  Crash logs, and the report a customer can send
  net.js                       Production and display computers: show server, discovery, media, updates
  remote.js                    Remote control: screen capture, mouse and keyboard (the live video is in the page)
  project.js                   Project folders in Documents/StageWall
  hz.js, native/               Reading and setting display refresh rates
  build.js                     The build code shown in Help ▸ About
  control.js                   Show control: HTTP and OSC
  phone.js                     the phone remote's page and its key
  gpu.js                       Graphics-card temperature and load
  convert.js                   Converting media to HAP, WAV and PNG
  own.js                       StageWall's own converter: video to HAP, sound to WAV
  dxv.js                       … and DXV, without loss
  inputs.js, streams.js        Web pages and live streams (RTMP, SRT) as Live inputs
  oldsounds.js                 WavPack, True Audio, and the packets of .ogg and .ogv
  readers.js                   Reads MP4, MOV, MKV, WebM, AVI, WMV, WAV, AIFF … for it
  mpeg.js                      … and MPG, VOB, TS, MTS, M2TS and MXF
  alac.js, mp2.js, ac3.js, …    AAC (aac.js), Apple Lossless, MPEG Layer II, Dolby Digital (AC-3), DTS (dts.js), TrueHD (mlp.js), Windows Media Audio (wma.js)
  conv.wasm                    H.264, H.265, Theora, H.263, VP6, DXV 3 High Quality, FFV1 and others of editing programs and old computers, ProRes, DNxHD, CineForm, Notch LC, DV, DivX/Xvid, WMV 9 and VC-1 (also interlaced), MPEG-1 and 2, HAP Q, Animation, and the HAP encoder (made from converter/own by build.sh)
  native/swwave.c              StageWall's own WAV reader. It is packed as libffmpeg.dylib / ffmpeg.dll: Electron looks for a file of that name, and doesn't start without it
  native/swmedia.c             Windows' own decoder for Windows Media Audio Professional, Lossless and Voice (only on Windows)
  deck.js                      runs a presentation live: in StageWall's player, or in PowerPoint or Keynote
  ndi.js, native/swndi.c       NDI sources, received with the NDI software installed on the computer
  player.js                    Keeps the place in a presentation that StageWall plays: which click it is at
downloads/                     The public downloads page, and what is copied there with each release
LEDVisualizer/Web/             The app's page (index.html), its reader of Keynote files (keynote.mjs), the 3D view (Ash View, ash.js), SlideWall (slide*.mjs; ppt.mjs and odp*.mjs read .ppt and .odp), the reader of PDF files (pdf.mjs, pdffonts.mjs, jbig2.mjs) and fonts
LEDVisualizer/                 Also the app's icon, its version for the Mac (Info.plist), and happy.c (HAP-py), the page's HAP decoder
installer/                     Mac .dmg/.pkg art, StageWall Display pages, Windows (NSIS) script and icon
build.sh                       Builds the Mac apps, .dmg and .pkg
build-windows.sh               Builds the Windows Setup.exe and portable .zip
own-library.sh                 Takes FFmpeg out of Electron, and stops the build if anything of it is left
Make *.command                 Double-click builders for a Mac
.github/workflows/             The cloud build
```
