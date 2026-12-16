'use strict';
/*
 * Output engine. Keeps the windows and NDI sources in step with the configuration:
 *   hdmi  a full-screen window on the chosen display; comes back by itself if the display is unplugged and plugged in
 *   ndi   an off-screen window whose frames go out at a fixed rate
 *   web   nothing to open here: the server serves every output at /out/<number>
 * If the page of an output ever crashes, it is opened again.
 */
const { BrowserWindow, screen, powerSaveBlocker } = require('electron');
const path = require('path');
const { NdiSender, straighten } = require('./ndi.js');

const PAGE = path.join(__dirname, '../web/output.html');
const PRELOAD = path.join(__dirname, 'preload.js');
const RES = { '1920x1080': [1920, 1080], '1280x720': [1280, 720], '3840x2160': [3840, 2160], '1080x1920': [1080, 1920] };

class Outputs {
  constructor(engine, onStatus) {
    this.engine = engine; this.onStatus = onStatus;
    this.live = {};   // output id -> { key, win, ndi, timer, status }
    this.enabled = false; this.blocker = null;
    const again = () => this.sync(true);
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, again);
    this.poll = setInterval(() => this._viewers(), 2000);
  }
  displays() {
    const prim = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), n: i + 1, primary: d.id === prim, w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor), name: d.label || '' }));
  }
  status(id) { const l = this.live[id]; return l ? l.status : { state: 'off' }; }
  _set(id, s) { const l = this.live[id]; if (l && JSON.stringify(l.status) !== JSON.stringify(s)) { l.status = s; this.onStatus(); } }

  /** Display for each HDMI output. "auto" = the first free one that is not the main display. */
  _displays(list) {
    const all = screen.getAllDisplays(), prim = screen.getPrimaryDisplay().id, used = new Set(), map = {};
    for (const o of list) if (o.display !== 'auto') { map[o.id] = all.find(d => String(d.id) === String(o.display)) || null; if (map[o.id]) used.add(map[o.id].id); }
    for (const o of list) if (o.display === 'auto') { const d = all.find(x => x.id !== prim && !used.has(x.id)); map[o.id] = d || null; if (d) used.add(d.id); }
    return map;
  }

  sync(force) {
    if (!this.enabled) return;
    const outs = this.engine.cfg.outputs, want = new Set();
    const where = this._displays(outs.filter(o => o.type === 'hdmi' && o.on));
    for (const o of outs) {
      if (!o.on || o.type === 'web') continue;
      want.add(o.id);
      const d = where[o.id];
      const key = o.type === 'hdmi' ? 'hdmi:' + (d ? d.id + JSON.stringify(d.bounds) : 'none') : ['ndi', o.name, o.res, o.fps, !!o.alpha].join(':');
      const l = this.live[o.id];
      if (l && l.key === key) continue;
      this._close(o.id);
      this.live[o.id] = { key, status: { state: 'starting' } };
      try { o.type === 'hdmi' ? this._hdmi(o, d) : this._ndi(o); } catch (e) { this._set(o.id, { state: 'error', error: e.code || e.message }); }
    }
    for (const id of Object.keys(this.live)) if (!want.has(id)) this._close(id);
    const screens = Object.values(this.live).some(l => l.win && !l.ndi);
    if (screens && this.blocker === null) this.blocker = powerSaveBlocker.start('prevent-display-sleep');
    if (!screens && this.blocker !== null) { powerSaveBlocker.stop(this.blocker); this.blocker = null; }
    this.onStatus();
  }
  _watch(o, win) {
    const l = this.live[o.id];
    win.webContents.on('render-process-gone', () => { if (this.live[o.id] === l) { l.key = 'crashed'; setTimeout(() => this.sync(), 200); } });
  }
  _hdmi(o, d) {
    if (!d) { this._set(o.id, { state: 'nodisplay' }); return; }
    const primary = d.id === screen.getPrimaryDisplay().id, b = d.bounds;
    const win = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height, frame: false, show: false, backgroundColor: '#000000', skipTaskbar: true, focusable: primary,
      title: 'TIMER EVENTS ' + o.name, autoHideMenuBar: true, webPreferences: { preload: PRELOAD, backgroundThrottling: false },
    });
    const l = this.live[o.id]; l.win = win;
    win.loadFile(PAGE, { query: { out: o.id } });
    win.once('ready-to-show', () => {
      win.setBounds(b); win.setFullScreen(true); win.showInactive();
      if (!primary) win.setAlwaysOnTop(true, 'screen-saver');
      this._set(o.id, { state: 'on', display: String(d.id) });
    });
    // on the main display it covers the panel, so Esc has to be able to close it
    win.webContents.on('before-input-event', (e, i) => { if (primary && i.type === 'keyDown' && i.key === 'Escape') this.engine.run('outputOn', { output: o.id, on: false }); });
    win.on('closed', () => { if (this.live[o.id] === l && l.win === win) { l.win = null; this.engine.run('outputOn', { output: o.id, on: false }); } });
    this._watch(o, win);
  }
  _ndi(o) {
    const l = this.live[o.id], [w, h] = RES[o.res] || RES['1920x1080'], fps = Math.max(5, Math.min(60, +o.fps || 25));
    l.ndi = new NdiSender(o.name || 'TIMER EVENTS');
    // The system may shrink a window that is larger than the display, hidden or not. So the window is always small
    // (640 on its long side) and is drawn at a higher pixel density, which gives the exact size and full sharpness.
    const k = Math.max(w, h) / 640;
    const win = l.win = new BrowserWindow({
      show: false, width: w / k, height: h / k, minWidth: 1, minHeight: 1, useContentSize: true, frame: false, transparent: !!o.alpha, backgroundColor: o.alpha ? '#00000000' : '#000000',
      webPreferences: { preload: PRELOAD, offscreen: { deviceScaleFactor: k }, backgroundThrottling: false },
    });
    win.webContents.setFrameRate(fps);
    let frame = null;
    win.webContents.on('paint', (e, dirty, img) => {
      const s = img.getSize();
      if (!s.width) return;
      const im = s.width !== w || s.height !== h ? img.resize({ width: w, height: h, quality: 'good' }) : img;
      frame = im.toBitmap(); if (o.alpha) straighten(frame);
    });
    win.loadFile(PAGE, { query: { out: o.id } });
    // steady pace: the last picture is sent again when nothing has changed
    let next = performance.now();
    const beat = () => {
      if (frame) l.ndi.send(frame, w, h, fps);
      next = Math.max(next + 1000 / fps, performance.now() - 100);
      l.timer = setTimeout(beat, Math.max(0, next - performance.now()));
    };
    beat();
    this._watch(o, win);
    this._set(o.id, { state: 'on', viewers: 0 });
  }
  _viewers() { for (const [id, l] of Object.entries(this.live)) if (l.ndi && l.status.state === 'on') this._set(id, { state: 'on', viewers: l.ndi.viewers() }); }
  _close(id) {
    const l = this.live[id]; if (!l) return;
    delete this.live[id];
    clearTimeout(l.timer);
    if (l.ndi) l.ndi.stop();
    if (l.win && !l.win.isDestroyed()) l.win.destroy();
  }
  windows() { return Object.values(this.live).map(l => l.win).filter(w => w && !w.isDestroyed()); }
  /** Shows each display's number on it for 4 seconds. */
  identify() {
    screen.getAllDisplays().forEach((d, i) => {
      const s = Math.round(Math.min(d.bounds.width, d.bounds.height) / 2.5);
      const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: s, height: s, frame: false, focusable: false, skipTaskbar: true, show: false, backgroundColor: '#ffc22e', webPreferences: { javascript: false } });
      w.setAlwaysOnTop(true, 'screen-saver');
      w.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;height:100vh;display:grid;place-items:center;font:700 70vh 'Segoe UI',sans-serif;color:#000">${i + 1}</body>`));
      w.once('ready-to-show', () => w.showInactive());
      setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 4000);
    });
  }
  stopAll() { this.enabled = false; clearInterval(this.poll); for (const id of Object.keys(this.live)) this._close(id); }
}
module.exports = { Outputs, RES };
