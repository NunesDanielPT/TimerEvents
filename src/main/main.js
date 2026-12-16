'use strict';
const { app, BrowserWindow, Menu, dialog, globalShortcut, ipcMain, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { Engine, eventFile } = require('./engine.js');
const { Outputs } = require('./outputs.js');
const { Server, addresses } = require('./server.js');
const { Updater } = require('./updater.js');
const { findRuntime } = require('./ndi.js');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('pt.danielnunes.timerevents');
// several videos-like windows at once: never let Chromium slow down one that it thinks is covered
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const ROOT = path.join(__dirname, '../..');
const VERSION = app.getVersion();
const COMPANION = app.isPackaged ? path.join(process.resourcesPath, 'companion') : path.join(ROOT, 'companion');
let panel = null, engine, outputs, server, updater, quitting = false, keyErrors = [];
const ok = w => w && !w.isDestroyed();
const pt = () => engine.cfg.lang !== 'en';

/* ---------- state to the windows ---------- */
function pushState() {
  const s = engine.snapshot();
  for (const w of [panel, ...outputs.windows()]) if (ok(w)) w.webContents.send('state', s);
}
function appState() {
  return {
    version: VERSION, displays: outputs.displays(), status: Object.fromEntries(engine.cfg.outputs.map(o => [o.id, outputs.status(o.id)])),
    ndi: !!findRuntime(), net: Object.assign({ ips: addresses() }, server.status, { peers: server.counts }), update: updater.s, recovered: engine.recovered, keyErrors,
  };
}
let appT = null;
function pushApp() { if (appT) return; appT = setTimeout(() => { appT = null; if (ok(panel)) panel.webContents.send('app', appState()); }, 40); }

/* ---------- shortcuts that work while another program has the focus ---------- */
const KEYNAME = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec', NumpadEnter: 'Enter', Minus: '-', Equal: '=', Comma: ',', Period: '.' };
const accel = k => k.split('+').map(x => KEYNAME[x] || x.replace(/^(Key|Digit)/, '').replace(/^Numpad(\d)$/, 'num$1')).join('+');
const ACTIONS = require('../shared/actions.js');
function bindGlobal() {
  globalShortcut.unregisterAll(); keyErrors = [];
  for (const [name, key] of Object.entries(engine.cfg.globalKeys || {})) {
    if (!key || !ACTIONS[name]) continue;
    let done = false;
    try { done = globalShortcut.register(accel(key), () => { const [c, a] = ACTIONS[name](engine.cfg); engine.run(c, a); }); } catch (e) { /* not a valid combination */ }
    if (!done) keyErrors.push(name);
  }
  pushApp();
}

/* ---------- panel ---------- */
function openPanel() {
  const a = screen.getPrimaryDisplay().workArea;
  panel = new BrowserWindow({
    width: Math.min(1460, a.width), height: Math.min(920, a.height), minWidth: 1000, minHeight: 620, show: false,
    backgroundColor: '#20272e', title: 'TIMER EVENTS', icon: path.join(ROOT, 'assets/icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  panel.loadFile(path.join(__dirname, '../ui/panel.html'));
  panel.once('ready-to-show', () => panel.show());
  panel.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  panel.webContents.on('will-navigate', e => e.preventDefault());
  panel.webContents.on('render-process-gone', () => { if (!quitting) panel.reload(); });
  panel.on('close', e => {
    if (quitting) return;
    const live = engine.cfg.outputs.filter(o => outputs.status(o.id).state === 'on').length;
    if (!engine.anyRunning && !live) return;
    const T = pt()
      ? ['Fechar o TIMER EVENTS?', 'Há timers a correr ou saídas ligadas. Ao fechar, as saídas HDMI e NDI desligam-se.', 'Fechar', 'Continuar aberto']
      : ['Close TIMER EVENTS?', 'Timers are running or outputs are on. Closing turns off the HDMI and NDI outputs.', 'Close', 'Keep it open'];
    if (dialog.showMessageBoxSync(panel, { type: 'warning', message: T[0], detail: T[1], buttons: [T[2], T[3]], defaultId: 1, cancelId: 1 }) === 1) e.preventDefault();
  });
  panel.on('closed', () => { panel = null; app.quit(); });
}

/* ---------- what only the panel can do ---------- */
const FILTER = [{ name: 'TIMER EVENTS', extensions: ['timerevents'] }];
const CMDS = {
  identify: () => outputs.identify(),
  async eventSave() {
    const name = (engine.cfg.eventName || 'evento').replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'evento';
    const r = await dialog.showSaveDialog(panel, { defaultPath: name + '.timerevents', filters: FILTER });
    if (r.canceled) return { canceled: true };
    await fs.promises.writeFile(r.filePath, JSON.stringify(eventFile(engine.cfg), null, 2));
    return { file: path.basename(r.filePath) };
  },
  async eventOpen() {
    const r = await dialog.showOpenDialog(panel, { filters: FILTER, properties: ['openFile'] });
    if (r.canceled) return { canceled: true };
    let data; try { data = JSON.parse(await fs.promises.readFile(r.filePaths[0], 'utf8')); } catch (e) { throw new Error('not a TIMER EVENTS file'); }
    const res = engine.run('loadEvent', { data });
    if (!res.ok) throw new Error(res.error);
    return { file: path.basename(r.filePaths[0]) };
  },
  async companionSave() {
    const f = fs.readdirSync(COMPANION).find(x => /^nunes-timerevents-.*\.tgz$/.test(x));
    if (!f) throw new Error('module file missing');
    const r = await dialog.showSaveDialog(panel, { defaultPath: path.join(app.getPath('downloads'), f), filters: [{ name: 'Companion', extensions: ['tgz'] }] });
    if (r.canceled) return { canceled: true };
    await fs.promises.copyFile(path.join(COMPANION, f), r.filePath);
    shell.showItemInFolder(r.filePath);
    return { file: path.basename(r.filePath) };
  },
  updateCheck: () => { updater.check(); },
  updateInstall: async () => { if (updater.s.state === 'available') await updater.download(); if (updater.s.state === 'ready') { quitting = true; shutdown(); updater.install(); } },
  updateSkip: () => { if (updater.skip) updater.skip(); },
  openUrl: a => { if (/^https?:\/\//.test(a.url)) shell.openExternal(a.url); },
  seenRecovery: () => { engine.recovered = false; pushApp(); },
};
ipcMain.handle('state', () => engine.snapshot());
ipcMain.handle('app', () => appState());
ipcMain.handle('run', (e, name, args) => engine.run(name, args));
ipcMain.handle('cmd', async (e, name, args) => {
  if (!panel || e.sender !== panel.webContents || !Object.prototype.hasOwnProperty.call(CMDS, name)) return { ok: false, error: 'unknown' };
  try { return Object.assign({ ok: true }, await CMDS[name](args || {})); } catch (err) { return { ok: false, error: err.message }; }
});

function shutdown() { if (shutdown.done) return; shutdown.done = true; engine.stop(); outputs.stopAll(); server.stop(); globalShortcut.unregisterAll(); }

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  engine = new Engine({ file: path.join(app.getPath('userData'), 'config.json'), lang: /^pt/i.test(app.getLocale()) ? 'pt' : 'en' });
  if (!engine.cfg.openOutputs && !engine.recovered) for (const o of engine.cfg.outputs) if (o.type !== 'web') o.on = false;
  updater = new Updater(pushApp);
  outputs = new Outputs(engine, pushApp);
  server = new Server(engine, pushApp, VERSION);
  let net = JSON.stringify(engine.cfg.net), keys = JSON.stringify(engine.cfg.globalKeys);
  engine.on('change', () => {
    pushState(); outputs.sync(); pushApp();
    const n = JSON.stringify(engine.cfg.net), k = JSON.stringify(engine.cfg.globalKeys);
    if (n !== net) { const port = JSON.parse(net).port; net = n; if (port !== engine.cfg.net.port) server.restart(); else server.repin(); }
    if (k !== keys) { keys = k; bindGlobal(); }
  });
  openPanel(); server.start(); bindGlobal();
  // after a crash the show comes first: straight back on air, no updating
  if (!engine.recovered && await updater.startup(engine.cfg.updates.auto, () => { quitting = true; shutdown(); })) return;
  outputs.enabled = true; outputs.sync();
  if (engine.recovered) updater.check();
  setInterval(() => updater.check(), 6 * 3600e3);
  setInterval(pushApp, 5000); // network cards that come and go
});
app.on('second-instance', () => { if (ok(panel)) { if (panel.isMinimized()) panel.restore(); panel.focus(); } });
app.on('before-quit', () => { quitting = true; if (engine) shutdown(); });
app.on('window-all-closed', () => app.quit());
