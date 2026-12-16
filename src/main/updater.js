'use strict';
/*
 * Updates from GitHub Releases (the same ones ShowKit installs).
 * On start-up, with automatic updates on, a new version is downloaded and installed before any output opens.
 * Later on nothing is ever installed without being asked: a show may be on.
 */
const { app } = require('electron');

class Updater {
  constructor(onStatus) {
    this.s = { state: 'idle', version: null, percent: 0, error: '', startup: false };
    this.onStatus = onStatus;
    const au = this.au = require('electron-updater').autoUpdater;
    au.autoDownload = false; au.autoInstallOnAppQuit = false;
    au.on('checking-for-update', () => this._set({ state: 'checking', error: '' }));
    au.on('update-available', i => this._set({ state: 'available', version: i.version }));
    au.on('update-not-available', () => this._set({ state: 'latest', version: null }));
    au.on('download-progress', p => this._set({ state: 'downloading', percent: Math.round(p.percent || 0) }));
    au.on('update-downloaded', i => this._set({ state: 'ready', version: i.version, percent: 100 }));
    au.on('error', e => this._set({ state: 'error', error: String((e && e.message) || e).split('\n')[0].slice(0, 160) }));
  }
  _set(p) { Object.assign(this.s, p); this.onStatus(); }
  async check() {
    if (!app.isPackaged) { this._set({ state: 'dev' }); return; }
    if (['downloading', 'ready', 'checking'].includes(this.s.state)) return;
    try { await this.au.checkForUpdates(); } catch (e) { /* reported by the error event */ }
  }
  async download() { if (this.s.state === 'available') { this._set({ state: 'downloading', percent: 0 }); try { await this.au.downloadUpdate(); } catch (e) { /* idem */ } } }
  install() { if (this.s.state === 'ready') this.au.quitAndInstall(true, true); }

  /** Resolves true if the app is about to restart into the new version. */
  async startup(auto, beforeInstall) {
    if (!app.isPackaged) { this._set({ state: 'dev' }); return false; }
    this._set({ startup: true });
    let skip; const skipped = new Promise(r => { skip = r; }); this.skip = () => skip('skip');
    const limit = ms => new Promise(r => setTimeout(() => r('late'), ms));
    let go = false;
    await Promise.race([this.check(), skipped, limit(6000)]); // no internet at the venue must not delay the app
    if (auto && this.s.state === 'available') {
      const r = await Promise.race([this.download().then(() => 'done'), skipped]);
      go = r === 'done' && this.s.state === 'ready';
    }
    this._set({ startup: false });
    if (go) { beforeInstall(); this.install(); }
    return go;
  }
}
module.exports = { Updater };
