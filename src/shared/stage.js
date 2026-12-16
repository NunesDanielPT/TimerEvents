/*
 * TIMER EVENTS — draws an output. The same code runs on HDMI, NDI, web pages and the panel's previews.
 *   const s = new Stage(element, { out: 'o1' })  or  { timer: 't1', layout: 'ring' }
 *   s.data(snapshot)   a new snapshot from the engine
 *   s.draw(now, wall)  call as often as wanted; the page is only touched when something changed
 */
(function (root) {
  'use strict';
  const C = root.Core;
  const TXT = {
    pt: { total: 'Total', next: 'A seguir', ends: 'Termina às' },
    en: { total: 'Total', next: 'Next', ends: 'Ends at' },
  };
  const FONTS = { barlow: ['"TE barlow"', .74], led: ['"TE led"', 1.02], mono: ['"TE mono"', .75], black: ['"TE black"', .74] };
  const cells = {};
  /** Width of a digit, a colon and a plus sign in this font, in em. */
  function cell(font) {
    if (cells[font]) return cells[font];
    const f = FONTS[font] || FONTS.barlow;
    const x = document.createElement('canvas').getContext('2d');
    x.font = '200px ' + f[0] + ', sans-serif';
    const w = s => x.measureText(s).width / 200;
    const m = { d: Math.max(...'0123456789'.split('').map(w)) + .012, k: w(':') + .02, p: w('+') * .6 + .05, f: f[0], lh: f[1] };
    if (document.fonts.check('200px ' + f[0])) cells[font] = m;
    return m;
  }
  const ready = document.fonts ? Promise.all(Object.values(FONTS).map(f => document.fonts.load('40px ' + f[0], '0:+'))).catch(() => {}) : Promise.resolve();

  function ink(c) {
    const n = parseInt(c.slice(1), 16), l = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
    return .2126 * l(n >> 16 & 255) + .7152 * l(n >> 8 & 255) + .0722 * l(n & 255) > .22 ? '#000000' : '#ffffff';
  }
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };
  const put = (e, k, v) => { const p = '_' + k; if (e[p] !== v) { e[p] = v; if (k === 'text') e.textContent = v; else if (k === 'cls') e.className = v; else e.style.setProperty(k, v); } };
  const show = (e, on) => { if (e._on !== on) { e._on = on; e.classList.toggle('hide', !on); } };

  function time(box, text, font) {
    const key = text + font;
    if (box._key === key) return;
    const m = cell(font), shape = text.replace(/\d/g, '0') + font + m.d;
    if (box._shape !== shape) {
      box._shape = shape; box.textContent = ''; let w = 0;
      for (const ch of text) { const i = el('i', ch === ':' ? 'k' : ch === '+' ? 's' : '', box); w += ch === ':' ? m.k : ch === '+' ? m.p : m.d; i._c = null; }
      box.style.fontFamily = m.f + ',sans-serif';
      for (const [k, v] of [['--d', m.d + 'em'], ['--k', m.k + 'em'], ['--p', m.p / .6 + 'em'], ['--w', w.toFixed(3)], ['--lh', m.lh]]) box.style.setProperty(k, v);
    }
    [...text].forEach((ch, i) => { const c = box.children[i]; if (c._c !== ch) { c._c = ch; c.textContent = ch; } });
    box._key = cells[font] ? key : null;
  }
  const bar = (b, frac) => put(b, 'transform', 'scaleX(' + (Math.round(frac * 2000) / 2000) + ')');

  class Stage {
    constructor(node, opts) { this.el = node; this.o = opts || {}; this.snap = null; this.kind = ''; this.own = node.className ? node.className + ' ' : ''; node.classList.add('stage'); }
    data(s) { this.snap = s; }

    _build(kind, n) {
      this.kind = kind + n; this.el.textContent = ''; const E = this.e = {};
      E.main = el('div', 'st-main', this.el);
      if (kind === 'all') { E.grid = el('div', 'st-grid', E.main); E.cells = []; }
      else {
        const b = el('div', 'st-body', E.main);
        E.head = el('div', 'st-head', b); E.title = el('div', 'st-title', E.head);
        E.name = document.createTextNode(''); E.title.appendChild(E.name); E.small = el('small', '', E.title);
        E.clock = el('div', 'st-clock', E.head);
        E.mid = el('div', 'st-mid', b);
        if (kind === 'ring') {
          E.mid.insertAdjacentHTML('beforeend', '<svg class="st-ring" viewBox="0 0 200 200"><circle class="t" cx="100" cy="100" r="96"/><circle class="v" cx="100" cy="100" r="96" pathLength="1000" stroke-dasharray="1000 1000"/></svg>');
          E.ring = E.mid.querySelector('.v');
        }
        if (kind === 'lights') { E.lamps = el('div', 'st-lamps blinks', E.mid); for (let i = 0; i < n; i++) el('u', '', E.lamps); }
        if (kind === 'panel') E.list = el('div', 'st-list', E.mid);
        E.time = el('div', 'st-time blinks', E.mid);
        E.foot = el('div', 'st-foot', b); E.total = el('span', '', E.foot); E.next = el('span', '', E.foot);
        E.bar = el('div', 'st-bar', b); E.fill = el('b', '', E.bar);
      }
      E.msg = el('div', 'st-msg', this.el); E.p = el('p', '', E.msg);
      E.corner = el('div', 'st-corner st-time', E.msg);
      E.flash = el('div', 'st-flash hide', this.el);
      if (!this.ro && root.ResizeObserver) { this.ro = new ResizeObserver(() => { if (this.e) this.e.p._fit = null; }); this.ro.observe(this.el); }
    }

    draw(now, wall) {
      const s = this.snap; if (!s) return;
      const cfg = s.cfg, rt = s.rt, o = this.o, T = TXT[cfg.lang] || TXT.pt;
      const out = o.out ? cfg.outputs.find(x => x.id === o.out) : null;
      const src = out ? out.source : o.timer || 'sel';
      const all = src === 'all';
      const t = all ? null : cfg.timers.find(x => x.id === (src === 'sel' ? cfg.selected : src)) || cfg.timers[0];
      let kind = all ? 'all' : o.layout || (out && out.layout !== 'auto' ? out.layout : t.layout);
      if (kind === 'all' && !all) kind = 'digits';
      const v = all ? null : C.view(t, rt.timers[t.id], cfg, now, wall);
      if (kind === 'panel' && !v.sub) kind = 'digits';
      if (v && v.mode === 'clock' && (kind === 'lights' || kind === 'ring' || kind === 'bar')) kind = 'digits';
      const lights = (t && t.lights) || cfg.lights;
      // the overtime stage reuses the last lamp, as on a real traffic light
      const nLamps = Math.max(1, lights.stages.filter((x, i) => i === 0 || +x.at > 0).length);
      if (this.kind !== kind + (kind === 'lights' ? nLamps : 0)) this._build(kind, kind === 'lights' ? nLamps : 0);
      const E = this.e, font = cfg.look.font;
      const sh = (out && out.show) || o.show || { title: true, sub: true, bar: true, clock: false, next: true };
      const black = !!(out && rt.black[out.id]);
      const alpha = !!(out && out.alpha && o.alpha !== false);
      const flashing = out && rt.flash[out.id] > now;
      const dim = Math.floor(now / 500) % 2 === 1;
      const msg = C.messageFor(rt, out ? out.id : '', now);
      const blink = v && v.blink;
      put(this.el, '--bg', cfg.look.bg);
      put(this.el, 'cls', this.own + 'stage l-' + kind + (alpha ? ' alpha' : '') + (black ? ' black' : '') + (cfg.look.glow ? ' glow' : '') + (dim && (blink || (msg && msg.blink)) ? ' dim' : ''));
      show(E.flash, !!flashing && Math.floor(now / 160) % 2 === 0 && !black);

      if (all) this._grid(cfg, rt, now, wall, dim);
      else {
        put(this.el, '--c', v.color); put(this.el, '--ink', ink(v.color));
        time(E.time, v.text, font);
        E.time.classList.toggle('blinks', !!blink);
        const title = v.sub && v.sub.name ? v.sub.name : t.name;
        if (E.name.data !== title) E.name.data = title;
        put(E.small, 'text', v.sub && v.sub.name && t.name ? t.name : '');
        show(E.title, sh.title); show(E.clock, sh.clock && v.mode !== 'clock');
        if (sh.clock) put(E.clock, 'text', C.clock(wall, false));
        show(E.head, sh.title || sh.clock);
        const other = v.sub && sh.sub ? (t.big === 'total' ? v.sub.name + ' ' + v.sub.text : T.total + ' ' + v.main.text) : '';
        const nxt = v.next && sh.next && kind !== 'panel' ? T.next + ' ' + v.next.name + ' ' + C.fmt(v.next.dur / 1000) : '';
        put(E.total, 'text', other); put(E.next, 'text', nxt); show(E.total, !!other); show(E.next, !!nxt);
        put(E.foot, 'cls', 'st-foot' + (other || nxt ? '' : ' gone'));
        const hasBar = v.mode !== 'clock' && !v.unlimited;
        show(E.bar, (sh.bar || kind === 'bar') && hasBar && kind !== 'ring'); bar(E.fill, v.mode === 'up' ? 1 - v.frac : v.frac);
        // digits use the height that the other rows leave free
        put(E.time, '--tall', (kind === 'bar' ? 49 : 88) - (sh.title || sh.clock ? 12 : 0) - (other || nxt ? 10 : 0) - (sh.bar && hasBar && kind !== 'bar' ? 7 : 0) + 'cqh');
        if (E.ring) { const a = Math.round((v.mode === 'up' ? 1 - v.frac : v.frac) * 2000) / 2; if (E.ring._a !== a) { E.ring._a = a; E.ring.setAttribute('stroke-dasharray', a + ' 1001'); E.ring.style.visibility = a ? '' : 'hidden'; } }
        if (E.lamps) {
          E.lamps.classList.toggle('blinks', !!blink); put(E.lamps, '--n', nLamps);
          const order = lights.stages.filter((x, i) => i === 0 || +x.at > 0).reverse(); // red at the top
          const lit = Math.max(0, nLamps - 1 - Math.min(v.stage, nLamps - 1));
          order.forEach((x, i) => { put(E.lamps.children[i], '--l', x.color); put(E.lamps.children[i], 'cls', i === lit ? 'on' : ''); });
        }
        if (E.list) {
          const max = 9, at = v.sub.index, from = Math.max(0, Math.min(at - 3, v.subs.length - max)), L = v.subs.slice(from, from + max);
          const k = JSON.stringify(L.map(x => [x.name, x.dur, x.state, x.state === 'done' && x.used ? Math.round(x.used / 1000) : 0]));
          if (E.list._k !== k) {
            E.list._k = k; E.list.textContent = ''; E.list.style.setProperty('--rows', Math.max(4, L.length));
            for (const x of L) { const d = el('div', x.state === 'ready' ? 'now' : x.state, E.list); el('span', '', d).textContent = x.name; el('span', '', d).textContent = C.fmt((x.state === 'done' && x.used != null ? x.used : x.dur) / 1000); }
          }
        }
      }

      const m = msg && !black ? msg : null;
      show(E.msg, !!m); show(E.corner, !!m && m.pos === 'full' && !!v);
      if (m) {
        put(E.msg, 'cls', 'st-msg ' + m.pos + (m.blink ? ' blinks' : ''));
        put(E.msg, '--mc', m.color); put(E.msg, '--mi', ink(m.color)); put(E.p, 'text', m.text);
        if (E.p._fit !== m.text + m.pos) { E.p._fit = m.text + m.pos; this._fit(E.msg, E.p); }
        if (v && m.pos === 'full') { time(E.corner, v.text, font); }
      }
    }
    _grid(cfg, rt, now, wall, dim) {
      const E = this.e, n = cfg.timers.length;
      const r = (this.el.clientWidth || 16) / (this.el.clientHeight || 9);
      put(E.grid, '--cols', String(Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n * r / 1.9))))));
      while (E.cells.length < n) { const c = el('div', 'st-cell', E.grid); c.h = el('h3', '', c); c.nm = document.createTextNode(''); c.h.appendChild(c.nm); c.sm = el('small', '', c.h); c.t = el('div', 'st-time', c); c.b = el('div', 'st-bar', c); c.f = el('b', '', c.b); E.cells.push(c); }
      while (E.cells.length > n) E.cells.pop().remove();
      cfg.timers.forEach((t, i) => {
        const c = E.cells[i], v = C.view(t, rt.timers[t.id], cfg, now, wall);
        put(c, 'cls', 'st-cell' + (v.st === 'idle' && v.mode !== 'clock' ? ' idle' : '')); put(c, '--c', v.color);
        if (c.nm.data !== t.name) c.nm.data = t.name; put(c.sm, 'text', v.sub ? v.sub.name : '');
        time(c.t, v.text, cfg.look.font); put(c.t, 'opacity', v.blink && dim ? '.2' : ''); show(c.b, v.mode !== 'clock' && !v.unlimited); bar(c.f, v.mode === 'up' ? 1 - v.frac : v.frac);
      });
    }
    /** Largest size at which the message fits its box. */
    _fit(box, p) {
      const W = box.clientWidth, H = box.clientHeight; if (!W || !H) { p._fit = null; return; }
      let lo = 4, hi = H * .8;
      for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; p.style.fontSize = mid + 'px'; (p.scrollHeight <= H * (box.classList.contains('full') ? .68 : .92) && p.scrollWidth <= W + 1) ? lo = mid : hi = mid; }
      p.style.fontSize = lo + 'px';
    }
  }
  Stage.ready = ready; Stage.ink = ink; Stage.FONTS = FONTS;
  root.Stage = Stage;
})(window);
