import { InstanceBase, InstanceStatus, Regex, runEntrypoint } from '@companion-module/base';
import WebSocket from 'ws';
import Core from './core.cjs';
import icons from './icons.json' with { type: 'json' };
import { bar, ring } from './ring.js';

const hex = c => parseInt(String(c).slice(1), 16) || 0;
const BG = 0x20272e, TX = 0xf1f4f6, INK = 0x161b20, MU = 0x3d4a55, WAIT = 0xffc22e, GO = 0x2fd071;
const dark = c => { const n = hex(c); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 120; };
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '.' : s);
const SLOTS = 10; // speakers with their own variables and buttons

class TimerEvents extends InstanceBase {
  async init(config) {
    this.vals = {}; this.shape = '';
    this.snap = { cfg: { lang: 'pt', timers: [], outputs: [], presets: [], messages: [], steps: [10, 60], look: {}, lights: Core.DEFAULT_LIGHTS, selected: '' }, rt: { timers: {}, black: {}, flash: {}, msgs: [] }, now: 0, wall: Date.now() };
    this.off = 0;
    this.define();
    this.timer = setInterval(() => this.refresh(), 200);
    await this.configUpdated(config);
  }
  async destroy() { clearInterval(this.timer); clearTimeout(this.again); this.gone = true; if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); this.ws.terminate(); } }
  async configUpdated(config) { this.config = config; this.connect(); }
  getConfigFields() {
    return [
      { type: 'static-text', id: 'info', width: 12, label: 'TIMER EVENTS', value: 'Os valores estão nas definições da app, em Companion. / You will find these values in the app, under Settings > Companion.' },
      { type: 'textinput', id: 'host', label: 'IP', width: 6, default: '127.0.0.1', regex: Regex.HOSTNAME },
      { type: 'number', id: 'port', label: 'Porta / Port', width: 3, default: 8140, min: 1, max: 65535 },
      { type: 'textinput', id: 'pin', label: 'PIN', width: 3, default: '' },
    ];
  }

  /* ---------- connection ---------- */
  connect() {
    clearTimeout(this.again);
    if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); this.ws.terminate(); this.ws = null; }
    if (!this.config.host) return this.updateStatus(InstanceStatus.BadConfig, 'IP');
    this.updateStatus(InstanceStatus.Connecting);
    const ws = (this.ws = new WebSocket(`ws://${this.config.host}:${this.config.port || 8140}/ws`, { handshakeTimeout: 4000 }));
    const retry = () => { if (!this.gone && this.ws === ws) { clearTimeout(this.again); this.again = setTimeout(() => this.connect(), 2000); } };
    ws.on('open', () => { ws.send(JSON.stringify({ hello: 'companion', pin: this.config.pin || '' })); this.beat(ws); });
    ws.on('message', d => {
      const m = JSON.parse(d.toString());
      if (m.state) { this.snap = m.state; this.online = true; if (!this.off) this.off = m.state.now - performance.now(); this.define(); this.refresh(true); }
      if (m.pong) this.off = m.now + (performance.now() - m.pong) / 2 - performance.now();
      if (m.auth !== undefined) m.auth ? this.updateStatus(InstanceStatus.Ok) : this.updateStatus(InstanceStatus.AuthenticationFailure, 'PIN');
      if (m.res && !m.res.ok) this.log('warn', m.res.error);
    });
    ws.on('close', () => { clearInterval(this.pinger); this.off = 0; this.online = false; this.updateStatus(InstanceStatus.Disconnected); this.refresh(true); retry(); });
    ws.on('error', e => { this.updateStatus(InstanceStatus.ConnectionFailure, e.message); retry(); });
  }
  beat(ws) { clearInterval(this.pinger); const p = () => ws.readyState === 1 && ws.send(JSON.stringify({ ping: performance.now() })); p(); this.pinger = setInterval(p, 5000); }
  run(cmd, args) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ id: 1, cmd, args: args || {} })); else this.log('warn', 'TIMER EVENTS: not connected'); }

  /* ---------- state ---------- */
  get L() { return this.snap.cfg.lang === 'en' ? (a, b) => b : a => a; }
  t(ref) { const c = this.snap.cfg; return ref === 'sel' ? c.timers.find(t => t.id === c.selected) : c.timers[+ref - 1]; }
  o(ref) { return this.snap.cfg.outputs[+ref - 1]; }
  view(ref) {
    const t = this.t(ref); if (!t) return null;
    const now = performance.now() + this.off;
    return Core.view(t, this.snap.rt.timers[t.id], this.snap.cfg, now, now + this.snap.wall - this.snap.now);
  }
  refresh(all) {
    const s = this.snap, c = s.cfg, v = {}, name = { idle: this.L('parado', 'stopped'), run: this.L('a correr', 'running'), pause: this.L('em pausa', 'paused') };
    for (const ref of ['sel', ...c.timers.map((t, i) => String(i + 1))]) {
      const w = this.view(ref), k = ref === 'sel' ? 'sel' : 't' + ref;
      v[k + '_name'] = w ? w.name : ''; v[k + '_short'] = w ? short(w.sub ? w.sub.name || w.name : w.name, 9).replaceAll(' ', '\u00a0') : ''; v[k + '_time'] = w && this.online ? w.text : '--:--';
      v[k + '_state'] = w ? (w.ended ? this.L('esgotado', 'time up') : name[w.st]) : ''; v[k + '_seconds'] = w ? Math.round(w.left / 1000) : 0;
      v[k + '_total'] = w && w.main ? w.main.text : ''; v[k + '_speaker'] = w && w.sub ? w.sub.name : ''; v[k + '_next'] = w && w.next ? w.next.name : '';
      if (ref === 'sel') for (let i = 0; i < SLOTS; i++) { const u = w && w.subs[i]; v[`sel_s${i + 1}_name`] = u ? short(u.name, 18) : ''; v[`sel_s${i + 1}_time`] = u ? Core.fmt(Math.floor((u.state === 'now' ? Math.abs(w.sub.left) : u.state === 'done' && u.used != null ? u.used : u.dur) / 1000)) : ''; }
    }
    c.outputs.forEach((o, i) => { v[`o${i + 1}_name`] = o.name; const t = c.timers.find(x => x.id === o.source); v[`o${i + 1}_timer`] = o.source === 'all' ? this.L('Todos', 'All') : t ? t.name : v.sel_name; });
    c.presets.forEach((p, i) => { v['p' + (i + 1)] = Core.fmtShort(p); });
    c.messages.forEach((m, i) => { v['m' + (i + 1)] = m.text; });
    v.clock = Core.clock(performance.now() + this.off + s.wall - s.now);
    const diff = {}; let n = 0;
    for (const k of Object.keys(v)) if (this.vals[k] !== v[k]) { diff[k] = v[k]; n++; }
    if (n) { this.vals = { ...this.vals, ...v }; this.setVariableValues(diff); }
    if (all) return this.checkFeedbacks();
    // the rings only need redrawing when a timer is moving
    const beat = Math.floor((performance.now() + this.off) / 500);
    if (beat !== this.last && Object.values(s.rt.timers).some(r => r.st === 'run' || r.st === 'pause')) { this.last = beat; this.checkFeedbacks('timer_look', 'timer_state', 'speaker'); }
  }

  /* ---------- definitions: rebuilt when names, numbers or the language change ---------- */
  define() {
    const c = this.snap.cfg, shape = JSON.stringify([c.lang, c.timers.map(t => [t.name, t.subs.length]), c.outputs.map(o => [o.name, o.type]), c.presets.length, c.messages.map(m => m.text), c.steps]);
    if (shape === this.shape) return; this.shape = shape;
    this.vars(); this.actions(); this.feedbacks(); this.presets();
  }
  vars() {
    const L = this.L, c = this.snap.cfg, d = [], add = (variableId, name) => d.push({ variableId, name });
    const one = (k, n) => { add(k + '_time', n + ': ' + L('tempo', 'time')); add(k + '_name', n + ': ' + L('nome', 'name')); add(k + '_short', n + ': ' + L('nome curto', 'short name')); add(k + '_state', n + ': ' + L('estado', 'state')); add(k + '_seconds', n + ': ' + L('segundos que faltam', 'seconds left')); add(k + '_total', n + ': ' + L('tempo total', 'total time')); add(k + '_speaker', n + ': ' + L('orador', 'speaker')); add(k + '_next', n + ': ' + L('a seguir', 'next')); };
    one('sel', L('Selecionado', 'Selected')); c.timers.forEach((t, i) => one('t' + (i + 1), t.name || 'Timer ' + (i + 1)));
    for (let i = 1; i <= SLOTS; i++) { add(`sel_s${i}_name`, L('Orador ', 'Speaker ') + i + ': ' + L('nome', 'name')); add(`sel_s${i}_time`, L('Orador ', 'Speaker ') + i + ': ' + L('tempo', 'time')); }
    c.outputs.forEach((o, i) => { add(`o${i + 1}_name`, L('Saída ', 'Output ') + (i + 1)); add(`o${i + 1}_timer`, L('Saída ', 'Output ') + (i + 1) + ': timer'); });
    c.presets.forEach((p, i) => add('p' + (i + 1), L('Tempo rápido ', 'Quick time ') + (i + 1))); c.messages.forEach((m, i) => add('m' + (i + 1), L('Mensagem ', 'Message ') + (i + 1)));
    add('clock', L('Horas', 'Time of day')); this.setVariableDefinitions(d); this.vals = {};
  }
  opts() {
    const L = this.L, c = this.snap.cfg, list = (A, f) => A.map((x, i) => ({ id: String(i + 1), label: `${i + 1}: ${f(x)}` }));
    const dd = (id, label, choices, def) => ({ type: 'dropdown', id, label, choices, default: def || (choices[0] && choices[0].id) || '1', allowCustom: true, tooltip: L('Número pela ordem na app', 'Number, in the app’s order') });
    const timers = list(c.timers, t => t.name), outs = list(c.outputs, o => o.name);
    return {
      timer: dd('timer', 'Timer', [{ id: 'sel', label: L('Selecionado na app', 'Selected in the app') }, ...timers], 'sel'),
      source: dd('timer', 'Timer', [{ id: 'sel', label: L('Selecionado na app', 'Selected in the app') }, { id: 'all', label: L('Todos', 'All') }, ...timers], 'sel'),
      output: dd('output', L('Saída', 'Output'), outs), outputAll: dd('output', L('Saída', 'Output'), [{ id: 'all', label: L('Todas', 'All') }, ...outs], 'all'),
      preset: dd('index', L('Tempo rápido', 'Quick time'), c.presets.map((p, i) => ({ id: String(i + 1), label: `${i + 1}: ${Core.fmtShort(p)}` }))), message: dd('index', L('Mensagem', 'Message'), list(c.messages, m => m.text)),
      on: { type: 'dropdown', id: 'on', label: L('Estado', 'State'), default: 'toggle', choices: [{ id: 'toggle', label: L('Trocar', 'Toggle') }, { id: 'on', label: L('Ligar', 'On') }, { id: 'off', label: L('Desligar', 'Off') }] },
      scope: { type: 'dropdown', id: 'scope', label: L('Acertar', 'Adjust'), default: 'auto', choices: [{ id: 'auto', label: L('O orador atual, se houver', 'The current speaker, if any') }, { id: 'total', label: L('O tempo total', 'The total time') }] },
    };
  }
  actions() {
    const L = this.L, O = this.opts(), A = {};
    const act = (id, name, options, map) => { A[id] = { name, options, callback: async (a, ctx) => { const o = { ...a.options }; for (const k of Object.keys(o)) if (typeof o[k] === 'string' && o[k].includes('$(')) o[k] = await ctx.parseVariablesInString(o[k]); const [cmd, args] = map(o); this.run(cmd, args); } }; };
    for (const [id, n] of [['toggle', L('Iniciar ou pausar', 'Start or pause')], ['start', L('Iniciar', 'Start')], ['pause', L('Pausar', 'Pause')], ['reset', L('Repor', 'Reset')], ['restart', L('Recomeçar', 'Restart')], ['next', L('Orador seguinte', 'Next speaker')], ['prev', L('Orador anterior', 'Previous speaker')], ['fit', L('Ajustar os oradores seguintes ao tempo que falta', 'Fit the next speakers to the time left')]]) act(id, n, [O.timer], o => [id, { timer: o.timer }]);
    act('select', L('Selecionar timer', 'Select timer'), [{ ...O.timer, choices: O.timer.choices.slice(1), default: '1' }], o => ['select', { timer: o.timer }]);
    act('select_step', L('Selecionar o timer seguinte ou anterior', 'Select the next or previous timer'), [{ type: 'dropdown', id: 'step', label: L('Sentido', 'Direction'), default: '1', choices: [{ id: '1', label: L('Seguinte', 'Next') }, { id: '-1', label: L('Anterior', 'Previous') }] }], o => ['select', { step: +o.step }]);
    act('add', L('Somar ou tirar tempo', 'Add or take time'), [O.timer, { type: 'number', id: 'sec', label: L('Segundos (negativo tira)', 'Seconds (negative takes away)'), default: 60, min: -36000, max: 36000 }, O.scope], o => ['add', o]);
    act('set', L('Definir tempo', 'Set time'), [O.timer, { type: 'textinput', id: 'time', label: L('Tempo (15 = minutos, 5:30, 45s)', 'Time (15 = minutes, 5:30, 45s)'), default: '15', useVariables: true }, { type: 'checkbox', id: 'start', label: L('Iniciar logo', 'Start at once'), default: false }], o => ['preset', o]);
    act('preset', L('Tempo rápido', 'Quick time'), [O.timer, O.preset, { type: 'checkbox', id: 'start', label: L('Iniciar logo', 'Start at once'), default: false }], o => ['preset', o]);
    act('goto', L('Passar para um orador', 'Go to a speaker'), [O.timer, { type: 'number', id: 'sub', label: L('Número do orador', 'Speaker number'), default: 1, min: 1, max: 99 }], o => ['goto', { timer: o.timer, sub: String(o.sub) }]);
    act('route', L('Enviar timer para uma saída', 'Send a timer to an output'), [O.output, O.source], o => ['route', o]);
    act('layout', L('Modelo de uma saída', 'Layout of an output'), [O.output, { type: 'dropdown', id: 'layout', label: L('Modelo', 'Layout'), default: 'auto', choices: [['auto', L('O do timer', 'The timer’s')], ['digits', L('Dígitos', 'Digits')], ['ring', L('Anel', 'Ring')], ['lights', L('Semáforo', 'Traffic light')], ['fill', L('Ecrã a cor', 'Full colour')], ['panel', L('Lista de oradores', 'Speaker list')], ['bar', L('Barra', 'Bar')]].map(([id, label]) => ({ id, label })) }], o => ['layout', o]);
    act('output', L('Ligar ou desligar saída', 'Turn an output on or off'), [O.output, O.on], o => ['outputOn', o]);
    act('black', L('Preto', 'Black'), [O.outputAll, O.on], o => ['black', o]);
    act('flash', L('Piscar', 'Flash'), [O.outputAll], o => ['flash', o]);
    act('message', L('Mensagem rápida', 'Quick message'), [O.message, O.outputAll], o => ['message', { index: o.index, target: o.output }]);
    act('message_text', L('Mensagem escrita', 'Written message'), [{ type: 'textinput', id: 'text', label: L('Texto', 'Text'), default: '', useVariables: true }, O.outputAll, { type: 'dropdown', id: 'pos', label: L('Lugar', 'Place'), default: 'bar', choices: [{ id: 'bar', label: L('Com o timer', 'With the timer') }, { id: 'full', label: L('Ecrã inteiro', 'Full screen') }] }, { type: 'checkbox', id: 'blink', label: L('A piscar', 'Blinking'), default: false }, { type: 'number', id: 'secs', label: L('Segundos no ecrã (0 = até tirar)', 'Seconds on screen (0 = until removed)'), default: 0, min: 0, max: 3600 }], o => ['message', { text: o.text, target: o.output, pos: o.pos, blink: o.blink, secs: o.secs }]);
    act('message_clear', L('Tirar mensagens', 'Take messages off'), [O.outputAll], o => ['messageClear', { target: o.output }]);
    this.setActionDefinitions(A);
  }
  feedbacks() {
    const L = this.L, O = this.opts(), F = {}, on = { bgcolor: WAIT, color: INK };
    const yes = (id, name, options, cb, defaultStyle = on) => { F[id] = { type: 'boolean', name, options, defaultStyle, callback: f => !!(this.online && cb(f.options, this.snap)) }; };
    F.timer_look = {
      type: 'advanced', name: L('Cor do semáforo e tempo que falta', 'Traffic-light colour and time left'),
      options: [O.timer, { type: 'dropdown', id: 'style', label: L('Estilo', 'Style'), default: 'bar', choices: [{ id: 'bar', label: L('Barra', 'Bar') }, { id: 'ring', label: L('Anel', 'Ring') }, { id: 'fill', label: L('Botão todo a cor', 'Whole button in colour') }] }],
      callback: f => {
        const v = this.online && this.view(f.options.timer); if (!v) return { color: 0x77838e };
        const off = v.blink && v.st === 'run' && Math.floor((performance.now() + this.off) / 500) % 2, c = hex(v.color);
        if (f.options.style === 'fill' || (v.over && !off)) return v.st === 'idle' && f.options.style === 'fill' ? {} : off ? { bgcolor: BG, color: c } : { bgcolor: c, color: dark(v.color) ? INK : 0xffffff };
        const w = f.image?.width || 72, h = f.image?.height || 72, draw = f.options.style === 'ring' ? ring : bar;
        return { color: v.st === 'idle' ? 0xa5b2bd : c, imageBuffer: draw(w, h, v.mode === 'clock' ? 1 : v.frac, v.st === 'idle' ? MU : c, MU), imageBufferEncoding: { pixelFormat: 'RGBA' }, imageBufferPosition: { x: 0, y: 0, width: w, height: h } };
      },
    };
    yes('timer_state', L('Estado do timer', 'Timer state'), [O.timer, { type: 'dropdown', id: 'state', label: L('Estado', 'State'), default: 'run', choices: [['run', L('A correr', 'Running')], ['pause', L('Em pausa', 'Paused')], ['idle', L('Parado no início', 'Stopped at the start')], ['over', L('Tempo esgotado', 'Time is up')]].map(([id, label]) => ({ id, label })) }], o => { const v = this.view(o.timer); return v && (o.state === 'over' ? v.ended : v.st === o.state); });
    yes('selected', L('Timer selecionado', 'Timer is selected'), [{ ...O.timer, choices: O.timer.choices.slice(1), default: '1' }], (o, s) => this.t(o.timer)?.id === s.cfg.selected, { bgcolor: TX, color: INK });
    yes('speaker', L('Orador a falar', 'Speaker is on'), [O.timer, { type: 'number', id: 'sub', label: L('Número do orador', 'Speaker number'), default: 1, min: 1, max: 99 }], o => { const v = this.view(o.timer); return v && v.sub && v.sub.index === o.sub - 1; }, { bgcolor: TX, color: INK });
    yes('output_on', L('Saída ligada', 'Output is on'), [O.output], o => this.o(o.output)?.on, { bgcolor: GO, color: INK });
    yes('output_black', L('Saída a preto', 'Output is black'), [O.outputAll], (o, s) => (o.output === 'all' ? s.cfg.outputs.length && s.cfg.outputs.every(x => s.rt.black[x.id]) : s.rt.black[this.o(o.output)?.id]));
    yes('output_timer', L('Timer nesta saída', 'Timer is on this output'), [O.output, O.source], o => { const x = this.o(o.output); return x && x.source === (o.timer === 'sel' || o.timer === 'all' ? o.timer : this.t(o.timer)?.id); }, { bgcolor: TX, color: INK });
    yes('message_on', L('Mensagem no ecrã', 'Message is on screen'), [{ ...O.message, choices: [{ id: 'any', label: L('Qualquer', 'Any') }, ...O.message.choices], default: 'any' }], (o, s) => (o.index === 'any' ? s.rt.msgs.length : s.rt.msgs.some(m => m.from === s.cfg.messages[+o.index - 1]?.id)));
    this.setFeedbackDefinitions(F);
  }
  presets() {
    const L = this.L, c = this.snap.cfg, P = {}, V = k => `$(${this.label}:${k})`;
    const base = { size: '14', color: TX, bgcolor: BG, alignment: 'center:bottom', pngalignment: 'center:center', show_topbar: false };
    const act = (actionId, options) => ({ actionId, options: options || {} });
    const add = (id, category, name, style, down, feedbacks, steps) => { P[id] = { type: 'button', category, name, style: { ...base, ...style }, steps: steps || [{ down: down, up: [] }], feedbacks: feedbacks || [] }; };
    const C = { t: 'Timers', s: L('Timer selecionado', 'Selected timer'), p: L('Tempos rápidos', 'Quick times'), o: L('Oradores', 'Speakers'), m: L('Mensagens', 'Messages'), x: L('Saídas', 'Outputs'), r: L('Enviar timers para as saídas', 'Send timers to outputs') };
    const step = s => (s % 60 ? s + ' s' : s / 60 + ' min');
    // press = start or pause, hold for a second = reset
    const hold = timer => [{ down: [], up: [act('toggle', { timer })], 1000: { options: { runWhileHeld: true }, actions: [act('reset', { timer })] } }];
    const face = (k, ref) => [{ text: `${V(k + '_short')}\n${V(k + '_time')}\n `, size: 13, alignment: 'center:center' }, [{ feedbackId: 'timer_look', options: { timer: ref, style: 'bar' } }]];

    c.timers.forEach((t, i) => { const n = String(i + 1), [st, fb] = face('t' + n, n); add('timer' + n, C.t, t.name, st, null, fb, hold(n)); });
    c.timers.forEach((t, i) => { const n = String(i + 1); add('select' + n, C.t, L('Selecionar ', 'Select ') + t.name, { text: V(`t${n}_name`), alignment: 'center:center' }, [act('select', { timer: n })], [{ feedbackId: 'selected', options: { timer: n }, style: { bgcolor: TX, color: INK } }]); });

    { const [st, fb] = face('sel', 'sel'); add('sel', C.s, L('Tempo', 'Time'), st, null, fb, hold('sel')); }
    const T = { timer: 'sel' };
    add('toggle', C.s, L('Iniciar ou pausar', 'Start or pause'), { text: L('Iniciar', 'Start'), png64: icons.play }, [act('toggle', T)], [{ feedbackId: 'timer_state', options: { ...T, state: 'run' }, style: { bgcolor: GO, color: INK, text: L('Pausar', 'Pause'), png64: icons.pause } }]);
    add('reset', C.s, L('Repor', 'Reset'), { text: L('Repor', 'Reset'), png64: icons.reset }, [act('reset', T)]);
    c.steps.forEach((s, i) => { add('minus' + i, C.s, '− ' + step(s), { text: step(s), png64: icons.minus }, [act('add', { ...T, sec: -s, scope: 'auto' })]); add('plus' + i, C.s, '+ ' + step(s), { text: step(s), png64: icons.plus }, [act('add', { ...T, sec: s, scope: 'auto' })]); });
    add('tprev', C.s, L('Timer anterior', 'Previous timer'), { text: L('Timer ant.', 'Prev timer'), png64: icons.prev }, [act('select_step', { step: '-1' })]);
    add('tnext', C.s, L('Timer seguinte', 'Next timer'), { text: L('Timer seg.', 'Next timer'), png64: icons.next }, [act('select_step', { step: '1' })]);
    add('clock', C.s, L('Horas', 'Time of day'), { text: V('clock'), png64: icons.clock }, []);

    c.presets.forEach((p, i) => add('p' + (i + 1), C.p, Core.fmtShort(p), { text: V('p' + (i + 1)), png64: icons.clock, size: '18' }, [act('preset', { ...T, index: String(i + 1), start: false })]));

    add('sprev', C.o, L('Orador anterior', 'Previous speaker'), { text: L('Anterior', 'Previous'), png64: icons.prev }, [act('prev', T)]);
    add('snext', C.o, L('Orador seguinte', 'Next speaker'), { text: V('sel_next') + ' ', png64: icons.next }, [act('next', T)]);
    add('fit', C.o, L('Ajustar seguintes', 'Fit the rest'), { text: L('Ajustar', 'Fit'), png64: icons.fit }, [act('fit', T)]);
    const most = Math.min(SLOTS, Math.max(3, ...c.timers.map(t => t.subs.length)));
    for (let i = 1; i <= most; i++) add('s' + i, C.o, L('Orador ', 'Speaker ') + i, { text: `${V(`sel_s${i}_name`)}\n${V(`sel_s${i}_time`)}`, alignment: 'center:center' }, [act('goto', { ...T, sub: i })], [{ feedbackId: 'speaker', options: { ...T, sub: i }, style: { bgcolor: TX, color: INK } }]);

    c.messages.forEach((m, i) => { const n = String(i + 1); add('m' + n, C.m, m.text, { text: V('m' + n), png64: icons.message, size: 11 }, [act('message', { index: n, output: 'all' })], [{ feedbackId: 'message_on', options: { index: n }, style: { bgcolor: WAIT, color: INK, png64: icons.message_on } }]); });
    add('mclear', C.m, L('Tirar mensagens', 'Take messages off'), { text: L('Tirar', 'Take off'), png64: icons.messageoff }, [act('message_clear', { output: 'all' })]);

    c.outputs.forEach((o, i) => { const n = String(i + 1); if (o.type !== 'web') add('o' + n, C.x, o.name, { text: V(`o${n}_name`), png64: icons[o.type] }, [act('output', { output: n, on: 'toggle' })], [{ feedbackId: 'output_on', options: { output: n }, style: { bgcolor: GO, color: INK, png64: icons[o.type + '_on'] } }]); });
    c.outputs.forEach((o, i) => { const n = String(i + 1); add('b' + n, C.x, L('Preto: ', 'Black: ') + o.name, { text: V(`o${n}_name`), png64: icons.black }, [act('black', { output: n, on: 'toggle' })], [{ feedbackId: 'output_black', options: { output: n }, style: { bgcolor: WAIT, color: INK, png64: icons.black_on } }]); });
    add('ball', C.x, L('Preto em todas', 'All to black'), { text: L('Preto', 'Black'), png64: icons.black }, [act('black', { output: 'all', on: 'toggle' })], [{ feedbackId: 'output_black', options: { output: 'all' }, style: { bgcolor: WAIT, color: INK, png64: icons.black_on } }]);
    add('flash', C.x, L('Piscar todas', 'Flash all'), { text: L('Piscar', 'Flash'), png64: icons.flash }, [act('flash', { output: 'all' })]);

    c.outputs.forEach((o, i) => { const n = String(i + 1); for (const [k, label] of [['sel', L('Selec.', 'Selected')], ...c.timers.map((t, j) => [String(j + 1), V(`t${j + 1}_name`)]), ['all', L('Todos', 'All')]]) add(`r${n}_${k}`, C.r, `${o.name}: ${k === 'sel' || k === 'all' ? label : c.timers[+k - 1].name}`, { text: `${V(`o${n}_name`)}\n← ${label}`, alignment: 'center:center' }, [act('route', { output: n, timer: k })], [{ feedbackId: 'output_timer', options: { output: n, timer: k }, style: { bgcolor: TX, color: INK } }]); });
    this.setPresetDefinitions(P);
  }
}
runEntrypoint(TimerEvents, []);
