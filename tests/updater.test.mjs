import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Module, { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = Module._load;
/** Updater with a pretend GitHub: what = 'new' | 'same' | 'offline' | 'hang' */
function rig(what) {
  const au = new EventEmitter(); au.installed = 0;
  au.checkForUpdates = async () => { au.emit('checking-for-update'); if (what === 'hang') return new Promise(() => {}); if (what === 'offline') { au.emit('error', new Error('net')); throw new Error('net'); } au.emit(what === 'same' ? 'update-not-available' : 'update-available', { version: '9.9.9' }); };
  au.downloadUpdate = async () => { au.emit('download-progress', { percent: 50 }); if (au.slow) await new Promise(() => {}); au.emit('update-downloaded', { version: '9.9.9' }); };
  au.quitAndInstall = () => { au.installed++; };
  Module._load = (n, ...r) => (n === 'electron' ? { app: { isPackaged: true } } : n === 'electron-updater' ? { autoUpdater: au } : load(n, ...r));
  delete require.cache[require.resolve('../src/main/updater.js')];
  const { Updater } = require('../src/main/updater.js'); const u = new Updater(() => {}); Module._load = load;
  return { au, u };
}
test('start-up installs a new version, closing the outputs first', async () => { const { au, u } = rig('new'); let closed = 0; assert.equal(await u.startup(true, () => { closed++; assert.equal(au.installed, 0); }), true); assert.equal(au.installed, 1); assert.equal(closed, 1); });
test('start-up without automatic updates only reports', async () => { const { au, u } = rig('new'); assert.equal(await u.startup(false, () => {}), false); assert.equal(au.installed, 0); assert.equal(u.s.state, 'available'); });
test('same version or no internet: straight on', async () => { for (const w of ['same', 'offline']) { const { au, u } = rig(w); assert.equal(await u.startup(true, () => {}), false); assert.equal(au.installed, 0); } });
test('"Not now" while downloading never installs', async () => { const { au, u } = rig('new'); au.slow = true; const p = u.startup(true, () => {}); setTimeout(() => u.skip(), 50); assert.equal(await p, false); assert.equal(au.installed, 0); });
test('a network that does not answer holds the app for 6 s at most', async () => { const { u } = rig('hang'); const t = Date.now(); assert.equal(await u.startup(true, () => {}), false); assert.ok(Date.now() - t < 6500); });
