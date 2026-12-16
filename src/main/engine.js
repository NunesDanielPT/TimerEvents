'use strict';
/*
 * TIMER EVENTS engine: owns the configuration and the running state, and executes every command.
 * The panel, shortcuts, phone remote, HTTP API and Companion all go through run(), so they
 * can never disagree about what a button does. No Electron in here: the tests run it in Node.
 */
const { EventEmitter } = require('events');
const fs = require('fs');
const Core = require('../shared/core.js');

const LAYOUTS = ['digits', 'ring', 'fill', 'panel', 'bar', 'all'];
const uid = p => p + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o));

function defaults(lang) {
  const en = lang === 'en';
  return {
    schema: 1,
    lang: en ? 'en' : 'pt',
    eventName: '',
    timers: [
      { id: 't1', name: en ? 'Speaker' : 'Orador', mode: 'down', dur: 900, until: '', over: 'count', big: 'sub', autoNext: false, lights: null, layout: 'digits', subs: [] },
    ],
    selected: 't1',
    outputs: [
      { id: 'o1', name: en ? 'Stage' : 'Palco', type: 'hdmi', on: false, source: 'sel', layout: 'auto', display: 'auto', res: '1920x1080', fps: 25, alpha: false, show: { title: true, sub: true, bar: true, clock: false, next: true } },
      { id: 'o2', name: en ? 'NDI timer' : 'Timer NDI', type: 'ndi', on: false, source: 'sel', layout: 'auto', display: 'auto', res: '1920x1080', fps: 25, alpha: false, show: { title: true, sub: true, bar: true, clock: false, next: true } },
    ],
    presets: [60, 180, 300, 600, 900, 1200, 1800, 2700, 3600],
    steps: [10, 60],
    messages: (en
      ? ['Please wrap up', 'One more question', 'Speak closer to the microphone', 'Time is up', 'Wait, please']
      : ['Terminar, por favor', 'Última pergunta', 'Falar mais perto do microfone', 'Tempo esgotado', 'Aguardar, por favor']
    ).map((text, i) => ({ id: 'm' + (i + 1), text, pos: i === 3 ? 'full' : 'bar', color: i === 3 ? '#ff4b3e' : '#ffffff', blink: i === 3, secs: 0 })),
    lights: clone(Core.DEFAULT_LIGHTS),
    look: { font: 'barlow', bg: '#000000', clockSecs: true, clockColor: '#ffffff', glow: false, tint: 'digits' }, // tint: digits | all
    net: { port: 8140, pin: '' },
    keys: {
      toggle: 'Space', reset: 'KeyR', next: 'ArrowRight', prev: 'ArrowLeft',
      addSmall: 'ArrowUp', subSmall: 'ArrowDown', addBig: 'Shift+ArrowUp', subBig: 'Shift+ArrowDown',
      black: 'KeyB', flash: 'KeyF', clearMsg: 'Escape', timerNext: 'PageDown', timerPrev: 'PageUp',
      preset1: 'Digit1', preset2: 'Digit2', preset3: 'Digit3', preset4: 'Digit4', preset5: 'Digit5', preset6: 'Digit6', preset7: 'Digit7', preset8: 'Digit8', preset9: 'Digit9',
    },
    globalKeys: {}, // same names; these work while another program has the focus
    updates: { auto: true },
    openOutputs: true,
  };
}

/** Saved values over the defaults, so files from older versions keep working. */
function merge(base, over) {
  if (over === undefined) return base;
  if (Array.isArray(base) || Array.isArray(over) || !base || !over || typeof base !== 'object' || typeof over !== 'object') return over;
  const out = Object.assign({}, base);
  for (const k of Object.keys(over)) {
    if (k === '__proto__') continue;
    out[k] = merge(base[k], over[k]);
  }
  return out;
}

class Engine extends EventEmitter {
  /** @param {object} o { file, mono(), wall(), lang } — clocks can be replaced in tests */
  constructor(o) {
    super();
    this.file = o.file || null;
    const base = Date.now() - performance.now();
    // Monotonic: if Windows corrects its clock in the middle of a talk, the timers do not jump.
    this.mono = o.mono || (() => base + performance.now());
    this.wall = o.wall || (() => Date.now());
    this.cfg = defaults(o.lang);
    this.rt = { timers: {}, black: {}, flash: {}, msgs: [] };
    this.recovered = false;
    this._load();
    this._fix();
    this._wait = null;
    this.ticker = o.noTick ? null : setInterval(() => this.tick(), 100);
  }

  /* ---------- files ---------- */
  _load() {
    if (!this.file) return;
    let d = null;
    for (const f of [this.file, this.file + '.bak']) {
      try { d = JSON.parse(fs.readFileSync(f, 'utf8')); break; } catch (e) { /* first run, or a damaged file */ }
    }
    if (!d || !d.cfg) return;
    this.cfg = merge(defaults(d.cfg.lang), d.cfg);
    if (d.rt && d.wall) {
      // Carry on after a crash or a power cut: whatever was running has kept running meanwhile.
      const gap = this.wall() - d.wall, now = this.mono();
      const live = Object.values(d.rt.timers || {}).some(r => r.st === 'run');
      const keep = gap >= 0 && gap < 12 * 3600e3;
      for (const [id, r] of Object.entries(d.rt.timers || {})) {
        if (!keep) continue;
        this.rt.timers[id] = Object.assign(clone(Core.IDLE), r, r.st === 'run' ? { t0: now - gap - (d.now - r.t0) } : {});
      }
      this.recovered = live && keep;
    }
  }
  _fix() {
    const c = this.cfg;
    if (!Array.isArray(c.timers) || !c.timers.length) c.timers = defaults(c.lang).timers;
    for (const t of c.timers) {
      if (!t.id) t.id = uid('t');
      t.dur = Math.max(0, Math.min(359999, Math.round(+t.dur) || 0));
      t.subs = (Array.isArray(t.subs) ? t.subs : []).map(s => ({ id: s.id || uid('s'), name: String(s.name || ''), dur: Math.max(0, Math.min(359999, Math.round(+s.dur) || 0)) }));
      if (!LAYOUTS.includes(t.layout)) t.layout = 'digits';
      const r = this.rt.timers[t.id];
      if (r && r.sub >= t.subs.length) { r.sub = Math.max(0, t.subs.length - 1); if (!t.subs.length) r.subAt = 0; }
    }
    if (!c.timers.some(t => t.id === c.selected)) c.selected = c.timers[0].id;
    for (const o of c.outputs) {
      if (!o.id) o.id = uid('o');
      if (o.layout !== 'auto' && !LAYOUTS.includes(o.layout)) o.layout = 'auto'; // a layout that no longer exists
      if (o.source !== 'sel' && o.source !== 'all' && !c.timers.some(t => t.id === o.source)) o.source = 'sel';
    }
    for (const id of Object.keys(this.rt.timers)) if (!c.timers.some(t => t.id === id)) delete this.rt.timers[id];
    if (!c.lights || !Array.isArray(c.lights.stages) || !c.lights.stages.length) c.lights = clone(Core.DEFAULT_LIGHTS);
  }
  save(sync) {
    if (!this.file) return;
    clearTimeout(this._saveT); this._saveT = null;
    const data = JSON.stringify({ cfg: this.cfg, rt: { timers: this.rt.timers }, now: this.mono(), wall: this.wall() }, null, 1);
    const tmp = this.file + '.tmp';
    const done = () => { try { fs.copyFileSync(this.file, this.file + '.bak'); } catch (e) { /* first save */ } fs.renameSync(tmp, this.file); };
    try {
      if (sync) { fs.writeFileSync(tmp, data); done(); }
      else if (!this._writing) {
        this._writing = true;
        fs.writeFile(tmp, data, err => { this._writing = false; try { if (!err) done(); } catch (e) { /* retried on the next change */ } });
      } else this._saveSoon();
    } catch (e) { /* disk full: keep running from memory */ }
  }
  _saveSoon() { if (!this._saveT && this.file) this._saveT = setTimeout(() => this.save(), 400); }

  /* ---------- state ---------- */
  snapshot() { return { cfg: this.cfg, rt: this.rt, now: this.mono(), wall: this.wall() }; }
  /** What goes over the network: the PIN never leaves this computer. */
  publicSnapshot() {
    const s = this.snapshot();
    return Object.assign({}, s, { cfg: Object.assign({}, s.cfg, { net: { port: s.cfg.net.port, locked: !!s.cfg.net.pin }, keys: undefined, globalKeys: undefined }) });
  }
  changed() {
    this._saveSoon();
    if (this._wait) return;
    this._wait = setImmediate(() => { this._wait = null; this.emit('change'); });
  }
  timer(ref) {
    const L = this.cfg.timers;
    if (ref === undefined || ref === null || ref === '' || ref === 'sel') return L.find(t => t.id === this.cfg.selected);
    return L.find(t => t.id === ref) || (/^\d+$/.test(String(ref)) ? L[+ref - 1] : null) || L.find(t => t.name.toLowerCase() === String(ref).toLowerCase()) || null;
  }
  output(ref) {
    const L = this.cfg.outputs;
    return L.find(o => o.id === ref) || (/^\d+$/.test(String(ref)) ? L[+ref - 1] : null) || L.find(o => o.name.toLowerCase() === String(ref).toLowerCase()) || null;
  }
  r(t) { return this.rt.timers[t.id] || (this.rt.timers[t.id] = clone(Core.IDLE)); }
  view(ref) { const t = this.timer(ref); return t && Core.view(t, this.r(t), this.cfg, this.mono(), this.wall()); }
  get anyRunning() { return Object.values(this.rt.timers).some(r => r.st === 'run'); }

  tick() {
    const now = this.mono();
    let dirty = false;
    for (const t of this.cfg.timers) {
      const r = this.rt.timers[t.id];
      if (!r || r.st !== 'run' || !t.autoNext || !t.subs.length) continue;
      // a while, not an if: after a crash several speakers may have gone by
      while (r.sub < t.subs.length - 1) {
        const s = t.subs[r.sub], d = Math.max(0, s.dur * 1000 + (r.subAdj[s.id] || 0));
        if (Core.elapsedOf(r, now) - r.subAt < d) break;
        r.used[s.id] = d; r.subAt += d; r.sub++; dirty = true;
      }
    }
    const n = this.rt.msgs.length;
    if (n) { this.rt.msgs = this.rt.msgs.filter(m => !m.exp || m.exp > now); dirty = dirty || this.rt.msgs.length !== n; }
    for (const id of Object.keys(this.rt.flash)) if (this.rt.flash[id] <= now) { delete this.rt.flash[id]; dirty = true; }
    if (dirty) this.changed();
  }

  /* ---------- commands ---------- */
  /** Runs a command by name. Returns { ok, error? }. */
  run(name, a) {
    const fn = Object.prototype.hasOwnProperty.call(COMMANDS, name) && COMMANDS[name];
    if (!fn) return { ok: false, error: 'unknown command: ' + name };
    try {
      const res = fn.call(this, a || {});
      this._fix();
      this.changed();
      return Object.assign({ ok: true }, res);
    } catch (e) { return { ok: false, error: e.message }; }
  }
  _t(a) { const t = this.timer(a.timer); if (!t) throw new Error('timer not found: ' + a.timer); return t; }
  _o(a) { const o = this.output(a.output); if (!o) throw new Error('output not found: ' + a.output); return o; }
  _goSub(t, r, i) {
    const now = Core.elapsedOf(r, this.mono());
    if (r.st !== 'idle') {
      const cur = t.subs[r.sub];
      if (i > r.sub) { if (cur) r.used[cur.id] = now - r.subAt; for (let k = r.sub + 1; k < i; k++) r.used[t.subs[k].id] = 0; }
      else for (let k = i; k < t.subs.length; k++) delete r.used[t.subs[k].id];
    }
    r.sub = i; r.subAt = now;
  }
  stop() { clearInterval(this.ticker); clearTimeout(this._saveT); this.save(true); }
}

const num = (v, name) => { const n = +v; if (v === '' || v == null || !isFinite(n)) throw new Error('invalid ' + name); return n; };
const secs = v => { if (typeof v === 'number' && isFinite(v)) return Math.round(v); const n = Core.parseTime(v); if (n == null) throw new Error('invalid time: ' + v); return n; };
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);

const COMMANDS = {
  start(a) {
    const t = this._t(a), r = this.r(t);
    if (r.st === 'run' || t.mode === 'clock') return;
    if (t.mode === 'until') { r.base = r.acc + Core.msUntil(t.until, this.wall()); r.adj = 0; }
    r.t0 = this.mono(); r.st = 'run';
  },
  pause(a) {
    const t = this._t(a), r = this.r(t);
    if (r.st !== 'run') return;
    r.acc = Core.elapsedOf(r, this.mono()); r.st = 'pause';
  },
  toggle(a) { const t = this._t(a); COMMANDS[this.r(t).st === 'run' ? 'pause' : 'start'].call(this, { timer: t.id }); },
  reset(a) { const t = this._t(a); this.rt.timers[t.id] = clone(Core.IDLE); },
  restart(a) { COMMANDS.reset.call(this, a); COMMANDS.start.call(this, a); },
  /** New length; a timer that is running carries on from what has already gone by unless restart is set. */
  set(a) {
    const t = this._t(a), r = this.r(t);
    const s = secs(a.time);
    if (s < 0) throw new Error('invalid time');
    if (t.mode === 'clock' || t.mode === 'until') t.mode = 'down';
    if (t.subs.length && a.scope === 'sub') { t.subs[r.sub].dur = s; delete r.subAdj[t.subs[r.sub].id]; return; }
    t.dur = s; r.adj = 0;
    if (a.restart) COMMANDS.restart.call(this, { timer: t.id });
  },
  /** Preset button: loads the length and goes back to the beginning, ready to start. */
  preset(a) {
    const t = this._t(a);
    const s = a.index != null ? this.cfg.presets[num(a.index, 'index') - 1] : secs(a.time);
    if (s == null) throw new Error('preset not found');
    COMMANDS.reset.call(this, { timer: t.id });
    COMMANDS.set.call(this, { timer: t.id, time: s, scope: 'total' });
    if (a.start) COMMANDS.start.call(this, { timer: t.id });
  },
  /** Adds or takes time. scope: auto (the current speaker if there are sub-timers) | sub | total */
  add(a) {
    const t = this._t(a), r = this.r(t), ms = Math.round(num(a.sec, 'sec') * 1000);
    if (t.mode === 'clock') return;
    if (t.subs.length && a.scope !== 'total') {
      const s = t.subs[r.sub];
      if (r.st === 'idle') s.dur = Math.max(0, s.dur + ms / 1000);
      else r.subAdj[s.id] = Math.max(-s.dur * 1000, (r.subAdj[s.id] || 0) + ms);
      return;
    }
    if (r.st === 'idle') { if (t.mode !== 'until') t.dur = Math.max(0, t.dur + ms / 1000); }
    else r.adj = Math.max(-(t.mode === 'until' ? r.base : t.dur * 1000), r.adj + ms);
  },
  next(a) { const t = this._t(a), r = this.r(t); if (r.sub < t.subs.length - 1) this._goSub(t, r, r.sub + 1); },
  /** Back to the start of this speaker; pressed again within 3 s, to the speaker before. */
  prev(a) {
    const t = this._t(a), r = this.r(t);
    if (!t.subs.length) return;
    const late = r.st !== 'idle' && Core.elapsedOf(r, this.mono()) - r.subAt > 3000;
    this._goSub(t, r, late ? r.sub : Math.max(0, r.sub - 1));
  },
  goto(a) {
    const t = this._t(a), r = this.r(t);
    const i = t.subs.findIndex(s => s.id === a.sub);
    const k = i >= 0 ? i : num(a.sub, 'sub') - 1;
    if (!t.subs[k]) throw new Error('sub-timer not found');
    this._goSub(t, r, k);
  },
  /** Shares the time that is left among the speakers still to come, in proportion to their slots. */
  fit(a) {
    const t = this._t(a), r = this.r(t), v = this.view(t.id);
    if (!v.sub || !v.rest || !v.main.total) return;
    const room = Math.max(0, v.main.left - Math.max(0, v.sub.left));
    t.subs.slice(r.sub + 1).forEach((s, i) => {
      const d = v.subs[r.sub + 1 + i].dur;
      const want = Math.floor(d / v.rest * room / 1000) * 1000;
      if (r.st === 'idle') s.dur = want / 1000; else r.subAdj[s.id] = want - s.dur * 1000;
    });
  },

  select(a) {
    const L = this.cfg.timers;
    if (a.step) { const i = L.findIndex(t => t.id === this.cfg.selected); this.cfg.selected = L[(i + Math.sign(a.step) + L.length) % L.length].id; return; }
    this.cfg.selected = this._t(a).id;
  },
  timerAdd(a) {
    const t = Object.assign(clone(defaults(this.cfg.lang).timers[0]), a.data || {}, { id: uid('t') });
    if (!a.data || !a.data.name) t.name = 'Timer ' + (this.cfg.timers.length + 1);
    t.subs = (t.subs || []).map(s => Object.assign({}, s, { id: uid('s') }));
    this.cfg.timers.push(t); this.cfg.selected = t.id;
    return { id: t.id };
  },
  timerCopy(a) { const t = this._t(a); return COMMANDS.timerAdd.call(this, { data: Object.assign(clone(t), { name: t.name + ' 2' }) }); },
  timerDel(a) {
    const t = this._t(a);
    if (this.cfg.timers.length < 2) throw new Error('at least one timer is needed');
    this.cfg.timers = this.cfg.timers.filter(x => x !== t);
  },
  timerSet(a) {
    const t = this._t(a), d = a.data || {};
    const r = this.r(t), cur = t.subs[r.sub];
    for (const k of ['name', 'mode', 'dur', 'until', 'over', 'big', 'autoNext', 'lights', 'layout', 'subs']) if (k in d) t[k] = d[k];
    // editing or reordering the list must not change who is speaking
    if (d.subs && cur) { const i = t.subs.findIndex(s => s.id === cur.id); if (i >= 0) r.sub = i; }
    if ('mode' in d && d.mode !== 'down' && d.mode !== 'up') COMMANDS.reset.call(this, { timer: t.id });
  },
  timerMove(a) {
    const L = this.cfg.timers, i = L.indexOf(this._t(a));
    const k = Math.max(0, Math.min(L.length - 1, num(a.to, 'to')));
    L.splice(k, 0, L.splice(i, 1)[0]);
  },

  /* outputs */
  route(a) { const o = this._o(a); o.source = a.timer === 'all' || a.timer === 'sel' ? a.timer : this._t(a).id; },
  layout(a) { const o = this._o(a); if (a.layout !== 'auto' && !LAYOUTS.includes(a.layout)) throw new Error('unknown layout'); o.layout = a.layout; },
  outputOn(a) { const o = this._o(a); o.on = a.on === 'toggle' || a.on === undefined ? !o.on : a.on === true || a.on === 'true' || a.on === '1' || a.on === 'on'; },
  outputAdd(a) {
    const type = ['hdmi', 'ndi', 'web'].includes(a.type) ? a.type : 'ndi';
    const o = Object.assign(clone(defaults('en').outputs[0]), { name: { hdmi: 'HDMI', ndi: 'NDI', web: 'Web' }[type] + ' ' + (this.cfg.outputs.filter(x => x.type === type).length + 1), type, on: type === 'web' }, a.data || {}, { id: uid('o') });
    this.cfg.outputs.push(o);
    return { id: o.id };
  },
  outputSet(a) { const o = this._o(a), d = Object.assign({}, a.data); delete d.id; if (d.show) d.show = Object.assign({}, o.show, d.show); Object.assign(o, d); },
  outputDel(a) { const o = this._o(a); this.cfg.outputs = this.cfg.outputs.filter(x => x !== o); delete this.rt.black[o.id]; },
  /** Black screen. Without an output, every output. */
  black(a) {
    const L = a.output && a.output !== 'all' ? [this._o(a)] : this.cfg.outputs;
    const on = a.on === undefined || a.on === 'toggle' ? !L.every(o => this.rt.black[o.id]) : a.on === true || a.on === 'true' || a.on === '1' || a.on === 'on';
    for (const o of L) if (on) this.rt.black[o.id] = true; else delete this.rt.black[o.id];
  },
  /** Flashes the picture for 3 s to catch the speaker's eye. */
  flash(a) { const L = a.output && a.output !== 'all' ? [this._o(a)] : this.cfg.outputs; for (const o of L) this.rt.flash[o.id] = this.mono() + 3000; },

  /* messages */
  message(a) {
    const q = a.id ? this.cfg.messages.find(m => m.id === a.id) : a.index ? this.cfg.messages[num(a.index, 'index') - 1] : null;
    if ((a.id || a.index) && !q) throw new Error('message not found');
    const m = Object.assign({ pos: 'bar', color: '#ffffff', blink: false, secs: 0 }, q, a);
    const text = String(m.text || '').trim().slice(0, 300);
    if (!text) throw new Error('empty message');
    const target = !a.target || a.target === 'all' ? 'all' : this._o({ output: a.target }).id;
    const s = Math.max(0, +m.secs || 0);
    this.rt.msgs = this.rt.msgs.filter(x => target !== 'all' && x.target !== target);
    this.rt.msgs.push({ id: uid('x'), from: q ? q.id : null, text, pos: m.pos === 'full' ? 'full' : 'bar', color: color(m.color, '#ffffff'), blink: m.blink === true || m.blink === 'true', target, exp: s ? this.mono() + s * 1000 : 0 });
  },
  messageClear(a) { this.rt.msgs = a.target && a.target !== 'all' ? this.rt.msgs.filter(m => m.target !== this._o({ output: a.target }).id && m.target !== 'all') : []; },

  /* settings: only these keys, merged */
  config(a) {
    const d = a.data || {};
    for (const k of ['lang', 'eventName', 'presets', 'steps', 'messages', 'lights', 'look', 'net', 'keys', 'globalKeys', 'updates', 'openOutputs']) {
      if (!(k in d)) continue;
      const v = d[k];
      this.cfg[k] = v && typeof v === 'object' && !Array.isArray(v) && k !== 'lights' && k !== 'keys' && k !== 'globalKeys' ? Object.assign({}, this.cfg[k], v) : v;
    }
    this.cfg.presets = this.cfg.presets.map(Number).filter(n => n > 0);
  },
  /** Opens an event file: timers, outputs, messages and looks, but not this computer's network, keys or updates. */
  loadEvent(a) {
    const d = a.data;
    if (!d || d.app !== 'timer-events' || !d.event || !Array.isArray(d.event.timers)) throw new Error('not a TIMER EVENTS file');
    const base = defaults(this.cfg.lang);
    for (const k of EVENT_KEYS) if (k in d.event) this.cfg[k] = merge(base[k], d.event[k]);
    for (const o of this.cfg.outputs) o.on = o.type === 'web'; // opening a file never puts anything on screen
    this.rt = { timers: {}, black: {}, flash: {}, msgs: [] };
  },
};
const EVENT_KEYS = ['eventName', 'timers', 'selected', 'outputs', 'presets', 'steps', 'messages', 'lights', 'look'];

/** Commands the network may use. Everything else (files, settings, adding outputs) is for the panel only. */
const REMOTE = new Set(['start', 'pause', 'toggle', 'reset', 'restart', 'set', 'preset', 'add', 'next', 'prev', 'goto', 'fit', 'select', 'route', 'layout', 'outputOn', 'black', 'flash', 'message', 'messageClear']);

function eventFile(cfg) {
  const event = {};
  for (const k of EVENT_KEYS) event[k] = cfg[k];
  return { app: 'timer-events', schema: 1, event };
}

module.exports = { Engine, defaults, LAYOUTS, REMOTE, eventFile };
