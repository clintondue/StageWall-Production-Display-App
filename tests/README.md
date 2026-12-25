# StageWall tests

Plain Node (22 or newer), no packages to install.

```
node tests/run.js          # quick tests, about a minute
node tests/run.js --app    # also StageWall Production + StageWall Display running for real
```

| File | What it checks |
|---|---|
| `show-control.test.js` | OSC and HTTP commands (scenarios, transport, volumes, display audio, blackout, master brightness), sent with Show Captain's own code |
| `timecode.test.js` | MIDI and Art-Net timecode at every rate, the rate warning, drop-frame labels, the Art-Net listener on UDP 6454 |
| `ltc.test.js` | LTC (timecode as sound) at every rate, with noise, weak and distorted signals |
| `master.test.js` | Blackout and master brightness fades, what goes to the display computers, the outputs' drawing |
| `page.test.js` | The page loads; display audio commands do what the buttons do; `/status` |
| `crashlog.test.js` | The crash log and its .zip, that both build scripts pack every part of the app, and use the same Electron |
| `app/built.test.js` | The built app, run once on a Mac in the cloud build: PowerPoint in the built-in player, a conversion, the NDI receiver |
| `app/app.test.js` | Both apps running: every command and MIDI and Art-Net timecode reach the display computer, with Production's window open and minimized; a crash, and the report it offers |

The compatibility tests use [Show Captain](https://github.com/vx-edgar/ShowCaptain)'s real senders. They fetch it once into
`tests/.showcaptain`, or use `SHOWCAPTAIN=/path/to/ShowCaptain`. The app test needs Linux with Xvfb, openbox and
xdotool, and `ELECTRON=/path/to/electron`. GitHub runs all of them on every push (`.github/workflows/tests.yml`).
