/*
 * TIMER EVENTS — shared timing core (no dependencies).
 * Used by the engine (Node), the panel, the outputs, the web pages and the Companion module,
 * so every screen works out exactly the same time from the same snapshot.
 *
 * A snapshot is { cfg, rt, now, wall }: `now` is the engine's monotonic clock in ms and
 * `wall` the matching wall-clock time, both taken when the snapshot was sent.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IDLE = { st: 'idle', acc: 0, t0: 0, adj: 0, sub: 0, subAt: 0, subAdj: {}, used: {} };

  const DEFAULT_LIGHTS = {
    unit: 'pct',            // pct = % of the time left | sec = seconds left
    gradual: false,         // blend the colour between stages instead of switching
    stages: [
      { at: null, color: '#2fd071', blink: false }, // from the start
      { at: 25, color: '#ffc22e', blink: false },
      { at: 10, color: '#ff4b3e', blink: false },
      { at: 0, color: '#ff4b3e', blink: true },     // time is up
    ],
  };

  /** Milliseconds from wall time `w` until the next "HH:MM[:SS]" (local time). */
  function msUntil(hms, w) {
    const p = String(hms || '').split(':').map(Number);
    if (!p.length || p.some(isNaN)) return 0;
    const d = new Date(w);
    d.setHours(p[0] || 0, p[1] || 0, p[2] || 0, 0);
    let ms = d.getTime() - w;
    if (ms < 0) { d.setDate(d.getDate() + 1); ms = d.getTime() - w; }
    return ms;
  }

  /** "90" = 90 min, "5:30" = 5 min 30 s, "1:05:00" = 1 h 5 min, "45s" = 45 s. Returns seconds or null. */
  function parseTime(s) {
    s = String(s == null ? '' : s).trim().toLowerCase().replace(',', '.');
    let m;
    if ((m = /^(\d+(?:\.\d+)?)\s*(m|min|')?$/.exec(s))) return Math.round(m[1] * 60);
    if ((m = /^(\d+)\s*(s|seg|sec|")$/.exec(s))) return +m[1];
    if ((m = /^(\d+)\s*h\s*(\d{1,2})?$/.exec(s))) return m[1] * 3600 + (+m[2] || 0) * 60;
    if ((m = /^(\d+):(\d{1,2})$/.exec(s))) return m[1] * 60 + +m[2];
    if ((m = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(s))) return m[1] * 3600 + m[2] * 60 + +m[3];
    return null;
  }

  const p2 = n => (n < 10 ? '0' : '') + n;
  /** Seconds to "M:SS" or "H:MM:SS". */
  function fmt(sec, opts) {
    sec = Math.abs(Math.trunc(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    if (h || (opts && opts.hours)) return h + ':' + p2(m) + ':' + p2(s);
    return p2(m) + ':' + p2(s);
  }
  /** Compact length for lists: "5 min", "1 h 30", "45 s". */
  function fmtShort(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec + ' s';
    if (sec % 60) return fmt(sec);
    const h = Math.floor(sec / 3600), m = (sec % 3600) / 60;
    return h ? h + ' h' + (m ? ' ' + p2(m) : '') : m + ' min';
  }
  function clock(w, secs) {
    const d = new Date(w);
    return p2(d.getHours()) + ':' + p2(d.getMinutes()) + (secs === false ? '' : ':' + p2(d.getSeconds()));
  }

  function hex(c) { const n = parseInt(String(c).slice(1), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, k) {
    const x = hex(a), y = hex(b);
    // blend in linear light, so green to amber does not turn muddy
    const v = x.map((c, i) => Math.round(Math.pow(Math.pow(c / 255, 2.2) * (1 - k) + Math.pow(y[i] / 255, 2.2) * k, 1 / 2.2) * 255));
    return '#' + v.map(n => (n < 16 ? '0' : '') + n.toString(16)).join('');
  }

  /** Which traffic-light stage applies. left/total in ms; total 0 = no limit. */
  function light(lights, left, total) {
    const L = lights || DEFAULT_LIGHTS;
    const st = L.stages;
    const base = { index: 0, color: st[0].color, blink: !!st[0].blink };
    if (!total) return base;
    const v = L.unit === 'sec' ? left / 1000 : left / total * 100;
    // stages run from the most time left to the least
    const list = st.map((s, i) => ({ i, at: i === 0 ? Infinity : +s.at, s })).sort((a, b) => b.at - a.at);
    let k = 0;
    for (let i = 1; i < list.length; i++) if (v <= list[i].at) k = i;
    const cur = list[k], next = list[k + 1];
    let color = cur.s.color;
    if (L.gradual && next && v > next.at) {
      const top = k === 0 ? (L.unit === 'sec' ? total / 1000 : 100) : cur.at;
      const span = top - next.at;
      if (span > 0) color = mix(cur.s.color, next.s.color, Math.min(1, Math.max(0, (top - v) / span)));
    }
    return { index: k, count: list.length, color, blink: !!cur.s.blink };
  }

  function elapsedOf(r, now) { return r.acc + (r.st === 'run' ? now - r.t0 : 0); }

  /** Whole seconds on screen: a countdown of 5:00 shows 5:00 for its first second and reaches 0:00 exactly on time. */
  const secsLeft = ms => (ms > 0 ? Math.ceil(ms / 1000 - 1e-6) : -Math.floor(-ms / 1000 + 1e-6));

  /**
   * Everything a screen needs to know about one timer.
   * @returns {object} st, text, over, left, total, frac, color, blink, stage, sub, subs, main
   */
  function view(t, rt, cfg, now, wall) {
    const r = Object.assign({}, IDLE, rt);
    const lights = t.lights || cfg.lights;
    if (t.mode === 'clock') {
      const c = lights.stages[0].color;
      return { id: t.id, name: t.name, mode: t.mode, st: r.st, text: clock(wall, cfg.look.clockSecs), over: false, left: 0, total: 0, frac: 1, color: cfg.look.clockColor || c, blink: false, stage: 0, subs: [], sub: null, ended: false };
    }
    const el = elapsedOf(r, now);
    let total;
    if (t.mode === 'until') total = r.st === 'idle' ? msUntil(t.until, wall) : (r.base || 0) + r.adj;
    else total = Math.max(0, t.dur * 1000 + r.adj);
    let left = total - el;
    const hold = t.over === 'hold';
    const unlimited = t.mode === 'up' && !total;

    const one = (lft, tot, e) => {
      const L = light(lights, unlimited ? 1 : lft, unlimited ? 0 : tot);
      const over = !unlimited && lft < 0 && tot > 0;
      const shown = hold && over ? 0 : lft;
      let text;
      if (t.mode === 'up') text = fmt(Math.floor((hold && over ? tot : e) / 1000 + 1e-6));
      else { const s = secsLeft(shown); text = (over && !hold && s < 0 ? '+' : '') + fmt(s); }
      return { left: lft, total: tot, text, over, color: L.color, blink: L.blink && r.st !== 'idle', stage: L.index, frac: unlimited ? 1 : tot ? Math.max(0, Math.min(1, lft / tot)) : 0 };
    };

    const main = one(left, total, el);
    const out = Object.assign({ id: t.id, name: t.name, mode: t.mode, st: r.st, elapsed: el, unlimited, main, sub: null, subs: [], ended: !unlimited && total > 0 && left <= 0 }, main);

    const subs = t.subs || [];
    if (subs.length) {
      const i = Math.min(r.sub, subs.length - 1);
      const durOf = s => Math.max(0, s.dur * 1000 + (r.subAdj[s.id] || 0));
      const subEl = el - r.subAt;
      let rest = 0;
      out.subs = subs.map((s, k) => {
        const d = durOf(s);
        const state = r.st === 'idle' ? (k === i ? 'ready' : k < i ? 'done' : 'todo') : k < i ? 'done' : k === i ? 'now' : 'todo';
        if (k > i) rest += d;
        return { id: s.id, name: s.name, dur: d, state, used: k < i ? (r.used[s.id] == null ? null : r.used[s.id]) : k === i && r.st !== 'idle' ? subEl : null };
      });
      const s = out.subs[i];
      const sv = one(s.dur - subEl, s.dur, subEl);
      out.sub = Object.assign({ id: s.id, name: s.name, index: i, count: subs.length }, sv);
      out.next = out.subs[i + 1] || null;
      out.planned = out.subs.reduce((a, x) => a + x.dur, 0);
      // spare time once everybody still to speak has used their slot (negative = the panel will run late)
      out.slack = total ? left - Math.max(0, s.dur - subEl) - rest : null;
      out.rest = rest;
      if (t.big !== 'total') Object.assign(out, sv);
    }
    return out;
  }

  /** The message a given output has to show, or null (the most recent one wins). */
  function messageFor(rt, outId, now) {
    const L = rt.msgs || [];
    for (let i = L.length - 1; i >= 0; i--) {
      const m = L[i];
      if ((m.target === 'all' || m.target === outId) && (!m.exp || m.exp > now)) return m;
    }
    return null;
  }

  return { IDLE, DEFAULT_LIGHTS, msUntil, parseTime, fmt, fmtShort, clock, mix, light, view, elapsedOf, messageFor };
});
