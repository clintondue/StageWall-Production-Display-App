# Testing StageWall on real hardware

The automatic tests run on a Linux machine without a graphics card. They check that features work, but they can't measure real playback smoothness, graphics-card use or the parts that only exist on macOS or Windows. Before a release, run this checklist on at least **one Mac and one Windows PC**, ideally one Production computer and two display computers.

Note for each item: ✅ works, ❌ fails (with what you saw), or — not tested.

## Setup

| | Computer | System | Graphics | StageWall build (Help ▸ About) |
|---|---|---|---|---|
| Production | | | | |
| Display 1 | | | | |
| Display 2 | | | | |

## 1. Install and start

- [✅] Mac: the .pkg installs; the app opens with Open Anyway (macOS 15+) or right-click ▸ Open.
- [✅] Mac Apple silicon: the **-AppleSilicon** installer runs natively (Activity Monitor ▸ Kind: Apple).
- [✅] Windows: Setup.exe installs (More info ▸ Run anyway); shortcuts are created.
- [✅] Production's installer (Setup.exe, .pkg) installs both apps; Display's installs only Display.
- [✅] StageWall Display: **Start at Login** (File menu) starts it after a restart.
- [ ] Help ▸ About shows version 1.5.2 and the same build code on every computer.
- [ ] With an older version installed, Help ▸ Check for Updates finds the new one, downloads it and opens the installer.
- [ ] Help ▸ Check for Updates answers (up to date, or a newer release).
- [ ] About (Help menu, and the app menu on a Mac) shows "NDI® is a registered trademark of Vizrt NDI AB", in both apps.
- [ ] Help ▸ Save Crash Report… saves a .zip on Mac and Windows, in Production and in StageWall Display (also from its tray / menu bar menu).
- [ ] End StageWall Production in Task Manager / Activity Monitor (Force Quit) and open it again: it offers the crash report. Close it normally and open it: it doesn't.
- [ ] First start on a computer without projects: the demo show is offered and plays within a minute, with sound.
- [ ] While an output plays: Help ▸ Check for Updates and Go Back say "Not during a show".
- [ ] Mac: Help ▸ Go Back to a Previous Version installs the earlier version (Help ▸ About shows it), and updating again works. The same on Windows.
- [ ] An older StageWall Display (1.3.4 or before) is marked in Screen Deck as needing the new installer.

## 2. Screen Deck

- [ ] Display computers appear in Production and can be added; each shows its number.
- [ ] With a **show network password** set on a display computer (File ▸ Show Network Password), Production asks for it once; a wrong one is refused.
- [ ] Wall Patch ▸ Device lists each display of each display computer.
- [ ] **Update StageWall Display** appears for a display computer on another build and brings it to Production's build.

## 3. Playback quality (watch the LED wall or the outputs)

- [ ] A 1:1 mapped output looks sharp at its full resolution (compare with the source video).
- [ ] A composition wider than 4096 px still looks sharp on each output.
- [ ] Open a project with many large files for the first time and press Go while **Preparing** still runs: the scenario plays as soon as its own files are ready.
- [ ] Close Production and open the same project again: no long Preparing.
- [ ] One HAP video over all outputs plays smoothly. Add a layer while it plays, and delete it: no black frame and no shift in the picture.
- [ ] Go with a fade between two HAP scenarios, Blackout and Identify: right on every output.
- [ ] One clip on several screens: all show the same frame.
- [ ] Turn the 3D view: it follows, and is sharp again when it rests. Leave it alone while nothing plays: the graphics card is nearly idle.
- [ ] StageWall Display on the Production computer with a heavy video: when it drops frames, the 3D preview pauses and says so.
- [ ] Two display computers playing side by side: the seam between them stays in sync for 10 minutes.
- [ ] Health line on each display card: frame rate close to the display's refresh rate, dropped frames near 0.
- [ ] Go between scenarios: no black or frozen frame.
- [ ] Add a scenario while playing: no black frame on the outputs.
- [ ] A video larger than 4096 px: Production warns about it.
- [ ] A HAP file at the wall's full size plays smoothly on a display computer (Media Library shows *Video (HAP …)*); a HAP Alpha file shows what's behind it.
- [ ] Mac and Windows: the app starts, WAV sound plays, and Help ▸ Licences ▸ Chromium doesn't name ffmpeg any more.
- [ ] A presentation with an MP4, an MP3 and an M4A in it: each plays on its slide, on Production and on a display computer.
- [ ] A PC without a video chip (or a virtual one): an MP4 from a phone is converted, and looks right.
- [ ] Mac and Windows: add an MP4, a ProRes, an MP3 and a JPEG. Each is converted (progress at the bottom), then shows as HAP, WAV or PNG in Media Library, and reaches the display computer.
- [ ] A video with sound: its ♪ Audio row appears, lips match on Production and on a display computer, and Mute works on both. A display that shows one screen plays the sound of the videos on the other screens too; ✕ removes a sound and Undo brings it back.
- [ ] Mac and Windows: double-click a screen in the 3D view and load a video; drag another from Finder or Explorer onto a screen.
- [ ] While the show plays, converting a long 4K file doesn't disturb the outputs.
- [ ] An HDR video from an iPhone, converted on a Mac and on a Windows PC with the graphics card: natural skin, whites not grey.
- [ ] Windows laptop with two graphics chips: smooth with High performance set (README ▸ Troubleshooting).

- [ ] A display computer with two or more outputs: film a video with fast sideways movement across them in slow motion; both sides of the seam change together.
- [ ] Follow timecode: film the LED wall next to the timecode display; the next scenario starts on its timecode. Adjust **Switch scenarios earlier by** if the wall is late.
- [ ] **File ▸ Prepare Show** with a new project: it converts, copies and says **Ready for the show**. Unplug an output's display: it says which one.
- [ ] While a scenario plays: add a scenario, load a new video and press Go at once. The display computers keep their picture, a bar at the bottom of Production shows converting and then sending, and the displays change by themselves, never black.
- [ ] Drag a scenario to another place while the show plays: nothing on the displays changes.
- [ ] File ▸ Clear Unused Media: only files no scenario uses are listed, they go to the Trash or Recycle Bin, and `original` stays as it was.
- [ ] Mac: a PowerPoint and a Keynote file play inside StageWall, on Production and on a display computer.
- [ ] Production and Display on one computer: the display's *StageWall media* storage doesn't grow by the size of the project.

## 4. Production on and off

- [ ] Close Production while playing: displays keep playing; reopen it: it lines up with no jump.
- [ ] Minimize Production: displays keep playing; restore it: it follows them.
- [ ] Minimize StageWall Display: it leaves the screen, its outputs keep playing smoothly.
- [ ] Task Manager / Activity Monitor: GPU use on the Production computer drops while a display computer is connected (light Ash View).

## 5. Reliability

- [ ] Kill StageWall Display's page (or force-quit its helper process): it comes back by itself and rejoins.
- [ ] Unplug a display computer's network: Production warns, and the card and Screen Deck button are marked; plug it back: it rejoins.
- [ ] Pull the network cable of the Production computer while a looping scenario plays, for a minute: the wall plays on and loops. Plug it in: within about 5 seconds a Go works again.
- [ ] File ▸ Restore a Previous Version: an earlier version opens; the one you left is listed too.

- [ ] Mac with Keynote, and with PowerPoint: play a layer with **Play with** set to the program, open another presentation in front, then remove the layer. Only StageWall's copy closes.
- [ ] Help ▸ Licences opens on Mac and Windows, in both apps, and every text can be read.
- [ ] A PowerPoint file plays on a Windows PC without the Visual C++ Redistributable installed.
- [ ] Update a 1.4.0 display computer from Screen Deck: it comes back by itself.
- [ ] Close Production right after a change and open it again: the change is there.
- [ ] Backup Production on a second computer: the main one asks **Allow** once, then it copies the show by itself; pull the main one's network cable while a scenario plays. The outputs don't stop, and Go on the backup works.
- [ ] Switch the network switch off for half a minute with a backup standing by: afterwards the main Production still has the display computers.
- [ ] Pull the network cable of Production, then restart a display computer: the wall is back by itself, in time with the other displays.
- [ ] The same, but let the other display go on to another scenario first (play once, then the next): the restarted one follows it.
- [ ] The same with the spare display computer.
- [ ] Help ▸ Hardware Test for 8 hours on each computer; add the report as a row in `downloads/HARDWARE.md` (the list goes public with its first result). Do it with 1, 2, 4 and 8 outputs to find what each graphics card can handle.
- [ ] Graphics card on each display card: Windows with NVIDIA shows name, temperature and load (compare with Task Manager); Windows with AMD/Intel and Mac show the load.
- [ ] Mac: the load matches Activity Monitor ▸ Window ▸ GPU History.

## 6. Show control

- [ ] A new installation, and one updated from 1.4.1: OSC and HTTP do nothing until **Allow control over the network** is ticked in Show Control; Production says once that a command came in. The phone remote and MIDI work without it.

- [ ] HTTP: `http://<production-ip>:47815/go/2` from another computer starts scenario 2; `/status` answers.
- [ ] OSC from Companion / QLab: `/stagewall/go 3`, `/stagewall/play`, `/stagewall/volume 0.5`.
- [ ] Production **minimized** (Mac and Windows): from Show Captain, pause, play and Go change the display computers' outputs; with **Follow MIDI timecode** on, running timecode starts them, a timecode jump moves them and stopping it pauses them. Restore Production: nothing jumps. Leave it minimized 10 minutes first on a Mac (App Nap).
- [ ] Art-Net timecode from Show Captain on **another** computer (and once on the same computer): **Timecode from: Art-Net**, Follow timecode on; Show Control shows the sender's address; the scenario follows, jumps and pauses with it. Show Captain at 29.97 non-drop: the rate warning appears.
- [ ] Blackout from Show Captain with a 2 s fade: every output (Production and each display computer) fades to black together; the red bar shows on Production; `/stagewall/master 0.5` then blackout off comes back at half brightness; click the red bar: full. Quit and reopen Production while black: still black. Restart a display computer while black: it comes back black.
- [ ] MIDI timecode from Show Captain (IAC Driver on a Mac, loopMIDI on Windows) at 25, 30 and 29.97 drop-frame fps: with **Follow MIDI timecode** on, the scenario starts at the set timecode and plays 10 minutes without a jump.
- [ ] Show Captain at 29.97 non-drop with MTC rate **24 / 25 / 30 fps, exact**: after about 20 seconds Show Control warns to choose 29.97 non-drop; with that choice, 10 minutes without a jump. The same for 23.976.
- [ ] Display audio from show control: `/stagewall/display/2/audio 0` silences Display 2 and its button shows **Audio off**; `/stagewall/display/2/audio/toggle` from a Companion button turns it back on (one press, one change); `http://<Production>:47815/status` lists it with `"audio": true`.
- [ ] MIDI Program Change and CC 7 from a controller.
- [ ] A lighting desk over Art-Net, and one over sACN: scenario, play, brightness, blackout and volume; switching it on changes nothing.
- [ ] A web page as a layer, with the right colours, and an RTMP stream from a phone and from OBS, on Production and on a display computer.
- [ ] Two projectors with **Projector blend…**: no brighter or darker strip in the overlap with a white picture.
- [ ] Two display computers locked with sync cards: Screen Deck says that the refreshes are in step; with **Same video frame** on, a fast video has no seam between them (slow motion).
- [ ] MIDI timecode from a DAW or QLab: Production follows it, and pauses when it stops.
- [ ] A capture card or camera as **Live input** on a screen shows on the display computer it's plugged into.
- [ ] NDI (Windows and Mac, with NDI Tools installed, none of its programs running): a source from another computer is in the Input list, shows on the display computers with the right colours, and comes back after its sender restarts. A see-through source shows what is behind it. A computer without NDI Tools says so.

## 7. Files

- [ ] File ▸ Export for StageWall Previz: the .zip opens complete in the web version.
- [ ] Double-click a layer's name on the timeline, change its X, Y, Width and Height: the LED outputs follow. Delete layer, then Undo: it is back with its media.
- [ ] While a show plays: edit a screen, Go to another scenario, Undo. The wall stays at that scenario, and the edit is taken back. With slides on the wall, the slide stays too.
- [ ] One video on two screens, the second layer starting 4 s later: on the wall each plays from its own start, with sound.
- [ ] Set a layer's Opacity to 50% and its Blend to Screen, then Multiply: the 3D view and the LED outputs show the same.
- [ ] Drag the start and the end of a video layer on the timeline, and give it a fade in and out: it starts, fades and stops at those times on the outputs.
- [ ] Give a layer two keyframes with another position, size and rotation: it moves smoothly on the outputs of all display PCs, without a break at the join of two screens.
- [ ] Mask a video with an ellipse with a soft edge, and with a PNG on another layer.
- [ ] Make a third PC the spare, wait until it says it is ready, and pull the network cable of a display PC during a show: the spare shows its outputs within about 7 seconds. Plug it in again and press Give them back.
- [ ] Also switch that display PC off with its power button: the spare takes over.
- [ ] Phone Remote: scan the code with an iPhone and an Android phone. Go, blackout (held, not tapped), volume and slides work.
- [ ] User Role: set a PIN, change to Operator, close and open Production: locked. A wrong PIN is refused, the right one unlocks.
- [ ] Setting a PIN shows a recovery code once. **Forgot PIN?** with that code removes the PIN; a wrong code is refused.
- [ ] With an audio interface of 4 or more channels: a track on 3–4 comes out of 3–4 only, on Production and on a display PC.
- [ ] Audio delay of 100 ms on a display PC: a clap in a video comes that much later there.
- [ ] NDI Output of the composition and of one screen: NDI Studio Monitor on another computer shows them in the right colours.
- [ ] Press Show Lock during playback: try to move a screen, delete a layer, rename a scenario and change a slice. Nothing changes. Go, 1–9, space, slides and volumes still work. Close and open Production: still locked.
- [ ] Choose a sound output for Production and for a display PC with an audio interface: the sound comes from it. Unplug it: the sound moves to the default output. Plug it in: it moves back.
- [ ] File ▸ Media Library: sizes and uses are right; Show in Folder works; a missing file can be found again.
- [ ] Select three screens (Cmd/Ctrl-click, then Shift-click, then **Select several**): drag the handles, align, space, set one size, Delete, Undo.
- [ ] File ▸ Export Stage Report: the PDF opens; its sizes match the inspector and its pixel maps match Wall Patch.
- [ ] File ▸ Weight & Power: type one panel's figures, quit, start again, make a new show with that panel: the figures are there, and the totals and the report use them. The window moves to another display.
- [ ] File ▸ Export Pixel Maps: one picture per output and Slices.csv match Wall Patch.
- [ ] Mac: macOS asks for camera access the first time a Live input is used.

## Timecode

- [ ] LTC from a real player into an audio input: the reader at the bottom shows the same timecode, and turns orange when it stops. With Follow on, the show keeps playing.
- [ ] Timecode routing: with Follow on, each scenario starts at its timecode, on the display computers too.
- [ ] Mac: choosing LTC asks for the Microphone.

## Slides

- [ ] A display PC without PowerPoint: add a .pptx with transitions, click animations, a video and sound. It plays, → goes one click further, the video plays with its sound.
- [ ] The same file on main and backup: both on the same step after ten clicks.
- [ ] The text uses the right fonts on every display PC.
- [ ] Go on a scenario with a .pptx: slide 1 shows at once, without a black frame, also right after another presentation.
- [ ] **Play with ▸ PowerPoint**, with PowerPoint installed: Windows display with PowerPoint: drop a .pptx with transitions, an animation, a video and sound on a screen. It plays on the output as in PowerPoint, and → goes one click further.
- [ ] The PowerPoint window never covers an output, also on a display computer whose monitors are all outputs.
- [ ] A presentation of your own that was already open in PowerPoint stays open.
- [ ] Main and backup: both on the same slide after ten changes.
- [ ] A display without PowerPoint shows the picture of one that has it, in the right colours.
- [ ] Add a real .key file on Windows: colours, pictures, bullets one by one, transitions and a video play. Compare each slide with Keynote.
- [ ] **Play with ▸ Keynote** with a Mac that has it: the live picture arrives on the Windows displays.
- [ ] Close Production: the presentation stays on. Open it again: still on, same slide.
- [ ] Change scenario and come back with Go: PDF and PowerPoint start at slide 1.
- [ ] A PDF fades from page to page on the outputs.
- [ ] A presenter's clicker changes the slides on the display computers.

## Signed build (see SIGNING.md)
With a test signature, skip the lines marked "real".
- [ ] real · Mac: the .pkg installs and both apps open with no "Open Anyway", on a Mac that never had StageWall.
- [ ] real · Windows: the installer shows your name as the publisher.
- [ ] Mac (Apple silicon and Intel): a .pptx plays with its sound and videos.
- [ ] Mac: an NDI source shows, with NDI Tools installed.
- [ ] Mac: a camera or capture card shows as Live input, and LTC is read from an audio input.
- [ ] Mac: Remote control shows and controls a display Mac.
- [ ] Mac: **Play with ▸ Keynote** opens Keynote, and Restart from Screen Deck restarts a display Mac.
- [ ] Mac and Windows: a video is converted to HAP, and System refresh rate can be changed.
- [ ] Mac and Windows: Start at Login, and **Update StageWall Display** from Production.
- [ ] Windows: uninstalling removes both apps. Installed into a folder with other files in it, those files are still there.
