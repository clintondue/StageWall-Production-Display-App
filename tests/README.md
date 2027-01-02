# StageWall tests

Plain Node (22 or newer), no packages to install.

```
node tests/run.js          # quick tests, about a minute
node tests/run.js --app    # also StageWall Production + StageWall Display running for real
```

| File | What it checks |
|---|---|
| `show-control.test.js` | OSC and HTTP commands (scenarios, transport, volumes, display audio, blackout, master brightness), sent with Show Captain's own code |
| `slidexml.test.js` | SlideWall's own XML reader |
| `timecode.test.js` | MIDI and Art-Net timecode at every rate, the rate warning, drop-frame labels, the Art-Net listener on UDP 6454 |
| `ltc.test.js` | LTC (timecode as sound) at every rate, with noise, weak and distorted signals |
| `master.test.js` | Blackout and master brightness fades, what goes to the display computers, the outputs' drawing |
| `page.test.js` | The page loads; display audio commands do what the buttons do; `/status` |
| `crashlog.test.js` | The crash log and its .zip, that both build scripts pack every part of the app, and use the same Electron |
| `pdf.test.js` | StageWall's own PDF reader: files packed, locked and damaged, letters of fonts, scanned pages |
| `pictures.test.js` | Pictures browsers can't read: Photoshop, OpenEXR, DPX, Targa, JPEG 2000, with damaged input |
| `own.test.js` | StageWall's own converter: file readers, Apple Lossless, the core (H.264, ProRes, HAP, DNxHD, Notch LC, DV, DivX/Xvid, WMV 9, VC-1 and H.265 also interlaced, MPEG-1 and 2, VP6, DXV 3) and the sounds (AAC, DTS, TrueHD, Windows Media) with damaged input, and the writer of the .mov |
| `hap.test.js` | The HAP decoder: the compiled one (`LEDVisualizer/happy.c`) gives the same as the script version, and refuses damaged data |
| `share.js` | Spout and Syphon for real: one helper sends, another finds and receives it, point by point. Windows and Mac only; every build runs it |
| `app/share.test.js` | The same in the app, with a stand-in for the helper: the picture comes in and the composition goes out |
| `keynote.test.js` | The reader of Keynote files, with files made up in the test: slides, text styles, tables old and new, charts, transitions, passwords, damaged files |
| `net.test.js` | Who gets the show, copied computers, who may command a display computer (copied ids, repeated and passed-on requests, passwords), downloads that are cut, what a display computer reports |
| `project.test.js` | Saving: media with the same name and size, copies that fail, the .zip export, when an older version is kept |
| `remote.test.js` | Remote control: mouse buttons and keys are let go when the connection is lost |
| `app/clips.test.js` | One video on two screens with different start times: Production and a display computer play each from its own start |
| `app/videosound.test.js` | A display computer plays the sound of every video, also of screens it doesn't show; the ✕ that removes a video's sound, Undo and opening again; one file as main sound and extra track |
| `app/stage.test.js` | Selecting, moving, aligning, spacing, sizing and deleting several screens at once, and the stage report as a PDF |
| `app/panels.test.js` | Weight & Power: figures typed once, filled in by themselves, kept in the show, corrected, exported and read back, and what the report says about them |
| `app/mapping.test.js` | Mapping: the menu beside the screens, Direct and Feed, cutting, turning, flipping and dragging rectangles, what lands on angled and curved screens with Parallel, and that a display computer draws it straight and the same |
| `app/scenarios.test.js` | A scenario duplicated from its right-click menu: content, media, players of its own, what plays goes on, saved and opened again |
| `app/cable.test.js` | A pulled network cable: the display plays on by itself, both sides notice, and they find each other again |
| `app/wave.test.js` | The waveform of a long sound is drawn without loading the whole file: hours of sound cost next to no memory |
| `app/deck.test.js` | A PowerPoint file with gigabytes of video: the videos stay in the file, each becomes HAP and each sound WAV, and memory stays low. It opens, and its first video runs on the slide |
| `app/wavkinds.test.js` | A sound added right after the start is converted soon, without a display computer. Packed and 64-bit .wav files are converted; usual ones are left as they are |
| `app/seam.test.js` | White HAP videos drawn straight to a display: no black line between slices or screens, at whole and broken places and sizes |
| `app/fadeseam.test.js` | The same where the picture is composed first, as during a fade between two scenarios |
| `app/swwave.test.js` | The WAV reader that stands in the place of FFmpeg, in the real Electron: every kind of .wav, and files it has to refuse. Run it first when Electron gets a new version |
| `app/own.test.js` | The same in the real app; stopping it, a show that starts meanwhile, and the list of what couldn't be read |
| `app/slides.test.js` | SlideWall (StageWall's own slide renderer) in the real app: shapes, tables, right-to-left text, things that move alone; what it can't read is left out and named |
| `reopen.test.js` | A presentation that is opened again while it is still opening opens; an engine that stops, while opening or later, leaves its reason in the crash log |
| `app/oldslides.test.js` | Old PowerPoint files (.ppt) and OpenDocument (.odp), read by StageWall itself: slide changes, animations, what is drawn |
| `app/pdf.test.js` | PDF pages in the app: colours, pictures, letters and lines where they should be |
| `app/ash.test.js` | Ash View, the 3D view: drawing, handles, walking round, choosing, models, a lost graphics card |
| `app/plain.test.js` | The same where the computer gives no WebGL: the screens, what hides what, and HAP videos |
| `app/pictures.test.js` | The same in the app: added to a screen they become PNG |
| `app/alpha.test.js` | The same in the app, and animated PNG, WebP and AVIF move, in the media library and on a slide |
| `app/pptmore.test.js` | PowerPoint's changing colours, triggers and trimmed videos, as PowerPoint writes them |
| `app/pptshow.test.js` | A bounce, a font inside the file and PowerPoint's special transitions |
| `licences.test.js` | Every library in the app is on the list with its licence text; Microsoft's files come from Microsoft |
| `update.test.js` | Which installer belongs to which computer, which versions are newer, going back on a Mac |
| `app/shows.test.js` | **Shows from every version so far** (`tests/shows/`) open with all their media, keep every setting when saved again, and are kept as they were |
| `app/backup.test.js` | A backup Production copies the show by itself; the main one is killed; the display computer doesn't stop, and the backup goes on |
| `app/update.test.js` | Updating and going back: never during a show, damaged downloads refused, the project saved first, install when closing |
| `app/safety.test.js` | The app as installed: closing right after a change, saves that fail, a crash, shows that bring code, its security policy, remote control |
| `app/media.test.js` | Undo after deleting a screen or scenario or replacing media, Undo leaves the scenario and the slide that show alone, volume from outside while another scenario is edited, copied screens with their own start time, no Undo into the show before, a capture card that drops out, asking before a 3D model is deleted, files that are missing for a while, saving while the show is locked |
| `app/old.test.js` | StageWall Display 1.4.1 as it was released, with this Production, as on two computers: it joins, plays, comes back and gets updated |
| `app/built.test.js` | The built app, run once on a Mac in the cloud build: PowerPoint in the built-in player, a conversion, the NDI receiver |
| `app/app.test.js` | Both apps running: every command and MIDI and Art-Net timecode reach the display computer, with Production's window open and minimized; a crash, and the report it offers |

The app tests run without FFmpeg, like the apps: `app/harness.js` builds StageWall's own WAV reader and gives it to Electron (needs a C compiler). `STAGEWALL_JUDGE=1` leaves Electron as it is, to compare. An `ffmpeg` program on the test computer is used as a second opinion on pictures, if there is one; nothing of it goes into the apps.
`formats/upper.aac` is from Chromium's test files (BSD licence).

**After changing the page** (`LEDVisualizer/Web/index.html`), run `node tests/csp.js`: only scripts whose fingerprint is in the page may run. The build scripts do it too.

**Before each release**, when the version number in `chromium/package.json` is new, make that version's own show and commit it. The tests fail without it, and a release isn't published when a test fails:

```
ELECTRON=/path/to/electron node tests/app/make-show.js      # writes tests/shows/<version>/
```

The compatibility tests use [Show Captain](https://github.com/vx-edgar/ShowCaptain)'s real senders. They fetch it once into
`tests/.showcaptain`, or use `SHOWCAPTAIN=/path/to/ShowCaptain`. The app test needs Linux with Xvfb, openbox and
xdotool, and `ELECTRON=/path/to/electron`. GitHub runs all of them on every push (`.github/workflows/tests.yml`).
