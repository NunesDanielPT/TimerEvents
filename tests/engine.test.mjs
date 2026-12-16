import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Engine, REMOTE, eventFile } = require('../src/main/engine.js');
const Core = require('../src/shared/core.js');

function rig(o = {}) {
  const c = { now: 1e6, wall: new Date(2026, 11, 16, 17, 0, 0).getTime() };
  const e = new Engine({ mono: () => c.now, wall: () => c.wall, noTick: true, ...o });
  e.go = s => { for (let i = 0; i < Math.round(s * 10); i++) { c.now += 100; c.wall += 100; e.tick(); } };
  e.c = c;
  return e;
}
const ok = r => assert.equal(r.ok, true, r.error);

test('countdown, overtime and exact zero', () => {
  const e = rig(); ok(e.run('preset', { time: '5' }));
  assert.equal(e.view().text, '05:00');
  e.run('start'); e.go(0.5); assert.equal(e.view().text, '05:00');
  e.go(0.6); assert.equal(e.view().text, '04:59');
  e.go(298.9); assert.equal(e.view().text, '00:00'); assert.equal(e.view().ended, true);
  e.go(65); assert.equal(e.view().text, '+01:05'); assert.equal(e.view().over, true);
  e.run('timerSet', { data: { over: 'hold' } }); assert.equal(e.view().text, '00:00');
});
test('pause, resume, reset', () => {
  const e = rig(); e.run('preset', { time: 60 }); e.run('toggle'); e.go(10); e.run('toggle'); e.go(30);
  assert.equal(e.view().text, '00:50'); e.run('toggle'); e.go(5); assert.equal(e.view().text, '00:45');
  e.run('reset'); assert.equal(e.view().text, '01:00'); assert.equal(e.view().st, 'idle');
});
test('colours by percentage, by seconds and gradual', () => {
  const e = rig(); e.run('preset', { time: 100 }); e.run('start');
  assert.equal(e.view().color, '#2fd071'); e.go(75); assert.equal(e.view().color, '#ffc22e');
  e.go(15); assert.equal(e.view().color, '#ff4b3e'); assert.equal(e.view().blink, false);
  e.go(10); assert.equal(e.view().blink, true);
  const L = { unit: 'sec', gradual: false, stages: [{ color: '#00ff00' }, { at: 30, color: '#ffff00' }, { at: 5, color: '#ff0000' }] };
  assert.equal(Core.light(L, 31000, 1e5).color, '#00ff00'); assert.equal(Core.light(L, 30000, 1e5).color, '#ffff00'); assert.equal(Core.light(L, 4000, 1e5).color, '#ff0000');
  const g = Core.light({ ...L, gradual: true }, 65000, 1e5).color;
  assert.notEqual(g, '#00ff00'); assert.notEqual(g, '#ffff00');
  assert.equal(Core.light({ ...L, gradual: true }, 1e5, 1e5).color, '#00ff00');
});
test('40-minute panel with 15 / 5 / 10 minute speakers', () => {
  const e = rig();
  e.run('timerSet', { data: { name: 'Painel', dur: 2400, subs: [{ name: 'Ana', dur: 900 }, { name: 'Rui', dur: 300 }, { name: 'Eva', dur: 600 }] } });
  let v = e.view(); assert.equal(v.text, '15:00'); assert.equal(v.main.text, '40:00'); assert.equal(v.slack, 600e3);
  e.run('start'); e.go(16 * 60); v = e.view();
  assert.equal(v.text, '+01:00'); assert.equal(v.main.text, '24:00'); assert.equal(v.slack, 9 * 60e3);
  e.run('next'); v = e.view(); assert.equal(v.sub.name, 'Rui'); assert.equal(v.text, '05:00'); assert.equal(v.subs[0].used, 16 * 60e3);
  e.run('add', { sec: 60 }); v = e.view(); assert.equal(v.text, '06:00'); assert.equal(v.main.text, '24:00');
  e.run('add', { sec: -60, scope: 'total' }); assert.equal(e.view().main.text, '23:00');
  e.run('next'); assert.equal(e.view().sub.name, 'Eva'); e.run('next'); assert.equal(e.view().sub.name, 'Eva');
  e.go(5); e.run('prev'); assert.equal(e.view().text, '10:00'); assert.equal(e.view().sub.name, 'Eva');
  e.run('prev'); assert.equal(e.view().sub.name, 'Rui');
  e.run('timerSet', { data: { big: 'total' } }); assert.equal(e.view().text, e.view().main.text);
});
test('automatic change of speaker is exact', () => {
  const e = rig();
  e.run('timerSet', { data: { dur: 60, autoNext: true, subs: [{ name: 'A', dur: 10 }, { name: 'B', dur: 20 }, { name: 'C', dur: 5 }] } });
  e.run('start'); e.go(15); assert.equal(e.view().sub.name, 'B'); assert.equal(e.view().text, '00:15');
  e.go(25); assert.equal(e.view().sub.name, 'C'); assert.equal(e.view().over, true);
});
test('fit shares what is left', () => {
  const e = rig();
  e.run('timerSet', { data: { dur: 1200, subs: [{ name: 'A', dur: 600 }, { name: 'B', dur: 300 }, { name: 'C', dur: 600 }] } });
  e.run('start'); assert.equal(e.view().slack, -300e3); e.run('fit'); const v = e.view();
  assert.equal(v.slack, 0); assert.equal(v.subs[1].dur, 200e3); assert.equal(v.subs[2].dur, 400e3);
});
test('until a time of day, also after a pause', () => {
  const e = rig(); e.run('timerSet', { data: { mode: 'until', until: '17:30' } });
  assert.equal(e.view().text, '30:00'); e.run('start'); e.go(600); assert.equal(e.view().text, '20:00');
  e.run('pause'); e.go(300); assert.equal(e.view().text, '20:00'); e.run('start'); assert.equal(e.view().text, '15:00');
});
test('count up with and without a limit', () => {
  const e = rig(); e.run('timerSet', { data: { mode: 'up', dur: 0 } }); e.run('start'); e.go(3601);
  assert.equal(e.view().text, '1:00:01'); assert.equal(e.view().color, '#2fd071'); assert.equal(e.view().over, false);
  e.run('timerSet', { data: { dur: 3600 } }); assert.equal(e.view().over, true);
});
test('several timers at once, each to its own output', () => {
  const e = rig(); e.run('timerAdd'); const [a, b] = e.cfg.timers;
  e.run('set', { timer: 1, time: '10' }); e.run('set', { timer: 2, time: '0:30' });
  e.run('start', { timer: 1 }); e.go(5); e.run('start', { timer: 2 }); e.go(5);
  assert.equal(e.view(a.id).text, '09:50'); assert.equal(e.view(b.id).text, '00:25');
  ok(e.run('route', { output: 1, timer: 2 })); assert.equal(e.cfg.outputs[0].source, b.id);
  ok(e.run('timerDel', { timer: b.id })); assert.equal(e.cfg.outputs[0].source, 'sel');
  assert.equal(e.run('timerDel', { timer: a.id }).ok, false);
});
test('messages: target, expiry, clear', () => {
  const e = rig(); ok(e.run('message', { text: 'Olá', target: 'o1', secs: 3 }));
  assert.equal(Core.messageFor(e.rt, 'o1', e.mono()).text, 'Olá'); assert.equal(Core.messageFor(e.rt, 'o2', e.mono()), null);
  e.go(3.2); assert.equal(e.rt.msgs.length, 0);
  ok(e.run('message', { index: 4 })); assert.equal(Core.messageFor(e.rt, 'o2', e.mono()).pos, 'full');
  e.run('messageClear'); assert.equal(e.rt.msgs.length, 0); assert.equal(e.run('message', { text: ' ' }).ok, false);
});
test('bad input never throws or corrupts', () => {
  const e = rig();
  for (const [n, a] of [['nope'], ['constructor'], ['start', { timer: 'x' }], ['set', { time: 'abc' }], ['add', { sec: 'x' }], ['goto', { sub: 3 }], ['route', { output: 'zz' }], ['loadEvent', { data: {} }], ['preset', { index: 99 }]]) assert.equal(e.run(n, a).ok, false, n);
  assert.equal(e.view().text, '15:00');
});
test('carries on after a crash; a damaged file falls back to the backup', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'te-')), 'c.json');
  const e = rig({ file }); e.run('preset', { time: 600 }); e.run('start'); e.go(60); e.save(true); e.save(true); clearTimeout(e._saveT);
  const make = () => { const c = { now: 50, wall: e.c.wall + 30e3 }; return new Engine({ file, mono: () => c.now, wall: () => c.wall, noTick: true }); };
  let f = make(); assert.equal(f.recovered, true); assert.equal(f.view().text, '08:30');
  fs.writeFileSync(file, '{broken'); f = make(); assert.equal(f.view().text, '08:30');
});
test('event file round trip, PIN stays here', () => {
  const e = rig(); e.run('config', { data: { net: { pin: '1234' } } }); e.run('timerSet', { data: { name: 'Gala' } });
  const file = JSON.parse(JSON.stringify(eventFile(e.cfg))); assert.equal(JSON.stringify(file).includes('1234'), false);
  assert.equal(JSON.stringify(e.publicSnapshot()).includes('1234'), false);
  const b = rig(); ok(b.run('loadEvent', { data: file })); assert.equal(b.view().name, 'Gala'); assert.equal(b.cfg.outputs[0].on, false);
  assert.equal(REMOTE.has('config') || REMOTE.has('loadEvent'), false);
});
test('files that used the removed traffic-light layout still open', () => {
  const e = rig(); const f = JSON.parse(JSON.stringify(eventFile(e.cfg))); f.event.timers[0].layout = 'lights'; f.event.outputs[0].layout = 'lights';
  ok(e.run('loadEvent', { data: f })); assert.equal(e.cfg.timers[0].layout, 'digits'); assert.equal(e.cfg.outputs[0].layout, 'auto');
});
test('time parsing', () => {
  for (const [s, v] of [['5', 300], ['5:30', 330], ['1:00:00', 3600], ['45s', 45], ['1h30', 5400], ['2,5', 150], ['x', null], ['', null]]) assert.equal(Core.parseTime(s), v, s);
});
