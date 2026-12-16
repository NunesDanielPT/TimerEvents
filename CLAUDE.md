# TIMER EVENTS: notes for Claude

- Repository NunesDanielPT/TimerEvents, part of ShowKit (catalog in `launcher-catalog`). Author: Daniel Nunes. Talk to him in European Portuguese; repository content is in English.
- Priority: **an output must never drop or freeze**. No heavy synchronous work in the main process.

## Rules
1. Every interface text is `L('português', 'English')`. Never add one without the other.
2. Times and colours are worked out only in `src/shared/core.js`. The Companion module gets its copy at build time.
3. Every control goes through a command in `engine.js`. Only those in `REMOTE` are open to the network.
4. `stage.js` draws HDMI, NDI, web and previews. Check any change in all layouts, in portrait and with 1:05:00 and +01:05.
5. New settings need a default in `defaults()` so that old files keep working.
6. Nothing installs by itself while the app is open; automatic updates only run at start-up, before the outputs open.
7. The NDI runtime is not shipped: it comes from NDI Tools.
8. Keep the credits (Settings > About): Daniel Nunes, ShowKit.
9. The module stays on `@companion-module/base` 1.12 so it works from Companion 4.0. Raise its version in `companion/package.json` whenever it changes.
10. Icons: `assets/icon.svg` is the source; Companion pictures come from `tools/companion-icons.mjs`.
