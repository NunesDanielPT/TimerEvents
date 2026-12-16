<p align="center"><img src="assets/icon.svg" width="120" alt="TIMER EVENTS"></p>

# TIMER EVENTS

Stage timers for live events. Run several timers at once and send each one to its own output: HDMI, NDI or any browser on the network. Part of [ShowKit](https://github.com/NunesDanielPT/launcher-catalog).

Created by **Daniel Nunes** ([github.com/NunesDanielPT](https://github.com/NunesDanielPT)). The interface is in Portuguese and English.

## Download

[Latest release](https://github.com/NunesDanielPT/TimerEvents/releases/latest): `TIMER-EVENTS-Setup-x.y.z.exe` (Windows 10/11, 64-bit). It can also be installed and updated from ShowKit.

## What it does

| | |
|---|---|
| **Timers** | Countdown, count up, until a time of day, clock. They keep the right time even if the app or the PC restarts. |
| **Speakers** | A 40-minute panel can have one speaker with 15 minutes, another with 5 and another with 10. Shows the speaker's time and the total, the spare time or the delay, and can share what is left among the next speakers. |
| **Traffic light** | The colour follows the time left. Any number of colours, by percentage or by time, stepped or gradual, blinking or not, for every timer or just for one. |
| **Outputs** | As many as needed. HDMI opens full screen on the chosen display and comes back if the cable is unplugged and plugged in. NDI from 720p to 4K, optionally transparent. Every output is also a web page for tablets, vMix or OBS. |
| **Layouts** | Digits, ring, traffic light, full colour, speaker list, bar, and every timer together. |
| **Messages** | To one output or all of them, next to the timer or full screen. |
| **Control** | Panel, keyboard, phone, Companion and HTTP. |

## Companion

1. In the app, open **Settings > Companion** and press **Save module** (or take `nunes-timerevents-x.y.z.tgz` from the release).
2. In Companion 4 or newer: **Modules > Import module package**.
3. Add the **TIMER EVENTS** connection with the IP of the PC and port 8140.
4. Drag the buttons from **Buttons > Presets**.

## HTTP API

`GET` or `POST` to `http://<ip>:8140/api/<command>`. Timers, outputs, messages and quick times are given by number, id or name; without `timer` the selected one is used. If a PIN is set, add `pin=`.

| Command | Parameters |
|---|---|
| `start` `pause` `toggle` `reset` `restart` `next` `prev` `fit` | `timer` |
| `preset` | `timer`, `time` (15 = minutes, 5:30, 45s) or `index`, `start=1` |
| `add` | `timer`, `sec` (negative takes away), `scope` = `auto` or `total` |
| `goto` | `timer`, `sub` (speaker number) |
| `select` | `timer`, or `step` = 1 / -1 |
| `route` | `output`, `timer` (number, `sel` or `all`) |
| `layout` | `output`, `layout` = `auto` `digits` `ring` `lights` `fill` `panel` `bar` |
| `outputOn` `black` | `output`, `on` = `on` `off` `toggle` |
| `flash` | `output` |
| `message` | `text` or `index`, `target`, `pos` = `bar` or `full`, `color`, `blink`, `secs` |
| `messageClear` | `target` |
| `state` | everything, as JSON |

## Requirements

- Windows 10/11, 64-bit.
- For NDI outputs: [NDI Tools](https://ndi.video/tools/) on the same PC. Everything else works without it.

## Development

[Electron](https://www.electronjs.org/) with plain HTML, CSS and JavaScript.

```bash
npm install
npm start            # run the app
npm test             # timer engine tests
npm run companion    # build the Companion module
npm run dist         # build the installer (needs the module built first)
```

| Path | What |
|---|---|
| `src/shared/core.js` | Works out times and colours; used by every screen and by the Companion module |
| `src/shared/stage.js` `stage.css` | Draws what goes on air |
| `src/main/engine.js` | State and commands, with no Electron |
| `src/main/outputs.js` `ndi.js` | HDMI windows and NDI sources |
| `src/main/server.js` | Web pages, HTTP API and WebSocket |
| `src/main/updater.js` | Updates from GitHub Releases |
| `src/ui/` | Panel and settings |
| `src/web/` | Network output and phone remote |
| `companion/` | Companion module |

To publish a version: raise `version` in `package.json`, add its section to `CHANGELOG.md` and push to `main`. GitHub Actions builds and publishes the release; the apps already installed and ShowKit pick it up. With `[no release]` in the commit message it only builds and tests.

---

NDI® is a registered trademark of Vizrt NDI AB. Companion is a project by Bitfocus. This project is not affiliated with either. MIT licence; fonts under the SIL Open Font License (see `assets/FONTS.md`).
