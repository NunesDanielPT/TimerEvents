/*
 * TIMER EVENTS — control panel. Sections are small functions that return HTML; a section is only rebuilt when its
 * HTML really changed, and never while something in it is being typed or clicked. Times are refreshed by tick().
 * Every text is written as L('português', 'English').
 */
'use strict';
const $ = s => document.querySelector(s);
const link = Link();
let S = null, A = null;
const L = (pt, en) => (S && S.cfg.lang === 'en' ? en : pt);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = n => ICONS.svg(n);
const cur = () => S.cfg.timers.find(t => t.id === S.cfg.selected);
const LAYOUTS = () => ({ digits: L('Dígitos', 'Digits'), ring: L('Anel', 'Ring'), lights: L('Semáforo', 'Traffic light'), fill: L('Ecrã a cor', 'Full colour'), panel: L('Lista de oradores', 'Speaker list'), bar: L('Barra', 'Bar') });
const opt = (v, txt, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(txt)}</option>`;
const T = sec => Core.fmt(sec);

let toastT;
function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
const ERR = { PIN: () => L('PIN errado', 'Wrong PIN'), 'at least one timer is needed': () => L('Tem de haver pelo menos um timer.', 'There has to be at least one timer.'), 'empty message': () => L('Escreve a mensagem primeiro.', 'Write the message first.'), 'not a TIMER EVENTS file': () => L('Este ficheiro não é um evento do TIMER EVENTS.', 'This is not a TIMER EVENTS event file.') };
const explain = e => (/^invalid time/.test(e) ? L('Tempo inválido. Escreve 15 (minutos), 5:30 ou 45s.', 'Invalid time. Type 15 (minutes), 5:30 or 45s.') : ERR[e] ? ERR[e]() : e);
async function run(name, args) { const r = await link.run(name, args); if (!r.ok) toast(explain(r.error)); return r; }
async function cmd(name, args) { const r = await api.cmd(name, args); if (!r.ok) toast(explain(r.error)); return r; }

/* ---------- careful re-rendering ---------- */
let down = false; const later = new Map();
const typing = box => { const a = document.activeElement; return a && box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'range'; };
function put(sel, html, after) {
  const box = $(sel);
  if (box._html === html) { later.delete(sel); return; }
  if ((down && box.contains(down)) || (typing(box) && !box._force)) { later.set(sel, [html, after]); return; }
  later.delete(sel); box._html = html; box.innerHTML = html; if (after) after(box);
}
const flush = () => setTimeout(() => { for (const [k, [h, a]] of [...later]) put(k, h, a); }, 0);
addEventListener('pointerdown', e => { down = e.target; }, true);
for (const ev of ['pointerup', 'pointercancel', 'dragend']) addEventListener(ev, () => { down = false; flush(); }, true);
addEventListener('focusout', flush);

/* ---------- sections ---------- */
function drawTop() {
  const n = A && A.net;
  put('#top', `<img src="../../assets/icon.png" alt=""><div class="brand">TIMER EVENTS<small>ShowKit</small></div>
    <input type="text" data-set="eventName" value="${esc(S.cfg.eventName)}" placeholder="${L('Nome do evento', 'Event name')}" aria-label="${L('Nome do evento', 'Event name')}">
    <button class="btn quiet ic" data-cmd="eventOpen" title="${L('Abrir evento', 'Open event')}">${ic('open')}</button><button class="btn quiet ic" data-cmd="eventSave" title="${L('Guardar evento', 'Save event')}">${ic('save')}</button>
    <span class="sp"></span>
    <button class="pill ${n && n.on ? 'ok' : 'bad'}" data-page="net">${n && n.on ? L('Rede ligada', 'Network on') : L('Rede desligada', 'Network off')}</button>
    <button class="pill ${n && n.peers.companion ? 'ok' : ''}" data-page="companion">Companion</button>
    <span class="hour num" id="hour"></span>
    <button class="btn" data-page="general">${ic('gear')}${L('Definições', 'Settings')}</button>`);
  const u = A && A.update; let h = '';
  if (A && A.recovered) h += `<div><span class="sp">${L('A app tinha-se fechado com timers a correr. Continuaram a contar e estão na hora certa.', 'The app had closed with timers running. They kept counting and are right on time.')}</span><button class="btn" data-cmd="seenRecovery">OK</button></div>`;
  if (u && !u.startup && ['available', 'downloading', 'ready'].includes(u.state)) h += `<div><span class="sp">${u.state === 'downloading' ? L(`A descarregar a versão ${u.version}: ${u.percent}%`, `Downloading version ${u.version}: ${u.percent}%`) : L(`Há uma versão nova (${u.version}).`, `There is a new version (${u.version}).`) + (S.cfg.updates.auto ? L(' Instala-se sozinha da próxima vez que abrires a app.', ' It installs by itself the next time you open the app.') : '')}</span>${u.state === 'downloading' ? '' : `<button class="btn" data-act="updateNow">${L('Instalar agora', 'Install now')}</button>`}</div>`;
  put('#notice', h);
  const b = $('#boot'), on = !!(u && u.startup && (u.state === 'available' || u.state === 'downloading' || u.state === 'ready') && S.cfg.updates.auto);
  b.hidden = !on;
  if (on) put('#boot', `<div><img src="../../assets/icon.png" alt=""><h2>${L('A atualizar para a versão', 'Updating to version')} ${esc(u.version)}</h2><div class="prog"><i style="width:${u.percent}%"></i></div><button class="btn" data-cmd="updateSkip">${L('Agora não', 'Not now')}</button></div>`);
}

function drawTimers() {
  const where = id => S.cfg.outputs.filter(o => o.on && (o.source === id || (o.source === 'sel' && id === S.cfg.selected) || o.source === 'all')).map(o => o.name).join(', ');
  put('#timers', `<div class="row"><h2 class="sp">Timers</h2><button class="btn" data-act="timerAdd">${ic('plus')}${L('Novo', 'New')}</button></div>` +
    S.cfg.timers.map((t, i) => `<div class="tcard${t.id === S.cfg.selected ? ' sel' : ''}" data-t="${t.id}" data-i="${i}" draggable="true">
      <span class="nm">${esc(t.name) || '&nbsp;'}</span><span class="tt"></span><span class="wh">${esc(where(t.id)) || L('Sem saída ligada', 'No output on')}</span>
      <button class="go" data-run="toggle" data-timer="${t.id}" aria-label="${L('Iniciar ou pausar', 'Start or pause')} ${esc(t.name)}"></button><span class="ln"></span></div>`).join(''));
}

function zones(lights, durSec) {
  const st = lights.stages.map((s, i) => ({ at: i ? (lights.unit === 'sec' ? (durSec ? Math.min(100, s.at / durSec * 100) : 0) : +s.at) : 100, c: s.color })).filter((s, i) => !i || s.at > 0).sort((a, b) => b.at - a.at);
  if (lights.gradual) return 'linear-gradient(90deg,' + st.map(s => `${s.c} ${100 - s.at}%`).join(',') + (st.length < 2 ? ',' + st[0].c + ' 100%' : '') + ')';
  return 'linear-gradient(90deg,' + st.map((s, i) => `${s.c} ${100 - s.at}% ${i + 1 < st.length ? 100 - st[i + 1].at : 100}%`).join(',') + ')';
}

function drawDeck() {
  const t = cur(), c = S.cfg, lights = t.lights || c.lights, M = { down: L('Decrescente', 'Countdown'), up: L('Crescente', 'Count up'), until: L('Até uma hora', 'Until a time'), clock: L('Relógio', 'Clock') };
  put('#deckhead', `<input type="text" class="name" data-tset="name" value="${esc(t.name)}" aria-label="${L('Nome do timer', 'Timer name')}">
    <select data-tset="mode" aria-label="${L('Tipo de contagem', 'Kind of count')}">${Object.entries(M).map(([k, v]) => opt(k, v, t.mode)).join('')}</select>
    ${t.mode === 'until' ? `<input type="time" data-tset="until" value="${esc(t.until)}">` : t.mode === 'clock' ? '' : `<input type="text" class="time num" data-time="total" value="${t.mode === 'up' && !t.dur ? '' : T(t.dur)}" placeholder="${t.mode === 'up' ? L('sem limite', 'no limit') : ''}" title="${L('15 = 15 minutos, 5:30, 1:00:00 ou 45s', '15 = 15 minutes, 5:30, 1:00:00 or 45s')}">`}
    <select data-tset="layout" aria-label="${L('Modelo', 'Layout')}">${Object.entries(LAYOUTS()).map(([k, v]) => opt(k, v, t.layout)).join('')}</select>
    <button class="btn" data-act="timerLights">${ic('light')}${t.lights ? L('Semáforo próprio', 'Own light') : L('Semáforo', 'Light')}</button>
    <button class="btn quiet ic" data-run="timerCopy" data-timer="${t.id}" title="${L('Duplicar timer', 'Duplicate timer')}">${ic('copy')}</button>
    <button class="btn quiet ic bad" data-act="timerDel" title="${L('Apagar timer', 'Delete timer')}">${ic('trash')}</button>`);

  const st = (S.rt.timers[t.id] || Core.IDLE).st, run = st === 'run', clock = t.mode === 'clock';
  const step = (s, sg) => `<button class="btn num" data-add="${sg * s}">${sg < 0 ? '−' : '+'}${s % 60 ? s + ' s' : s / 60 + ' min'}</button>`;
  put('#transport', clock ? '' : `<div class="tp">
      ${t.subs.length ? `<button class="btn" data-run="prev" title="${L('Orador anterior', 'Previous speaker')}">${ic('prev')}</button>` : ''}
      ${step(c.steps[1], -1)}${step(c.steps[0], -1)}
      <button class="btn main ${run ? '' : 'run'}" data-run="toggle">${ic(run ? 'pause' : 'play')}${run ? L('Pausar', 'Pause') : st === 'pause' ? L('Continuar', 'Resume') : L('Iniciar', 'Start')}</button>
      ${step(c.steps[0], 1)}${step(c.steps[1], 1)}
      ${t.subs.length ? `<button class="btn" data-run="next" title="${L('Orador seguinte', 'Next speaker')}">${ic('next')}${L('Seguinte', 'Next')}</button>` : ''}
      <button class="btn" data-run="reset">${ic('reset')}${L('Repor', 'Reset')}</button></div>
    ${t.mode === 'until' ? '' : `<div class="chips">${c.presets.map((p, i) => `<button class="btn num" data-preset="${i + 1}" title="${i < 9 && c.keys['preset' + (i + 1)] ? L('Tecla', 'Key') + ' ' + keyName(c.keys['preset' + (i + 1)]) : ''}">${Core.fmtShort(p)}</button>`).join('')}<button class="btn quiet" data-page="presets">${L('Alterar', 'Edit')}</button></div>`}`);

  drawTape(t, lights);
  const rows = t.subs.map((s, i) => `<tr data-sub="${s.id}" data-i="${i}"><td class="grip" draggable="true" title="${L('Arrastar para ordenar', 'Drag to reorder')}">${i + 1}</td><td><input type="text" class="nm" data-sname="${s.id}" value="${esc(s.name)}" placeholder="${L('Nome do orador', 'Speaker name')}"></td>
    <td><input type="text" class="du" data-sdur="${s.id}" value="${T(s.dur)}" aria-label="${L('Tempo', 'Time')}"></td><td><span class="us mu"></span></td>
    <td><button class="btn quiet ic" data-goto="${s.id}" title="${L('Passar para este orador', 'Go to this speaker')}">${ic('play')}</button></td><td><button class="btn quiet ic bad" data-sdel="${s.id}" title="${L('Retirar', 'Remove')}">${ic('close')}</button></td></tr>`).join('');
  put('#subs', clock ? '' : `<div class="bar"><h2>${L('Oradores', 'Speakers')}</h2><button class="btn" data-act="subAdd">${ic('plus')}${L('Orador', 'Speaker')}</button>${t.subs.length
    ? `<span class="slack num"></span><button class="btn" data-run="fit" title="${L('Reparte o tempo que falta pelos oradores seguintes', 'Shares the time left among the next speakers')}">${ic('fit')}${L('Ajustar seguintes', 'Fit the rest')}</button><span class="sp"></span>
      <label class="ck"><input type="checkbox" data-tck="autoNext"${t.autoNext ? ' checked' : ''}>${L('Passar sozinho', 'Move on by itself')}</label>
      <div class="seg" role="group"><button data-big="sub" class="${t.big !== 'total' ? 'on' : ''}">${L('Orador em grande', 'Speaker in large')}</button><button data-big="total" class="${t.big === 'total' ? 'on' : ''}">${L('Total em grande', 'Total in large')}</button></div>`
    : `<span class="mu sp">${L('Divide este timer por oradores, cada um com o seu tempo.', 'Split this timer between speakers, each with their own time.')}</span>`}
    </div>${rows ? `<table class="sub">${rows}</table>` : ''}`);
}

function drawTape(t, lights) {
  if (!t.subs.length) { put('#tape', ''); return; }
  const c = link.clock(), v = Core.view(t, S.rt.timers[t.id], S.cfg, c.now, c.wall), total = v.main.total;
  // pieces are as long as each one really took, or is going to take
  const len = v.subs.map(s => (s.state === 'done' && s.used != null ? s.used : s.state === 'now' ? Math.max(s.dur, s.used || 0) : s.dur));
  const sum = len.reduce((a, b) => a + b, 0), free = total - sum;
  put('#tape', `<div class="tape">${v.subs.map((s, i) => `<button class="pc ${s.state}" data-goto="${s.id}" style="flex:${Math.max(1, Math.round(len[i] / 1000))} 1 0;--zones:${zones(lights, s.dur / 1000)}"><b>${esc(s.name) || '&nbsp;'}</b><span>${T(Math.floor((s.state === 'done' && s.used != null ? s.used : s.dur) / 1000))}</span></button>`).join('')}${Math.abs(free) >= 1000 ? `<div class="free${free < 0 ? ' late' : ''}" style="flex:${Math.round(Math.abs(free) / 1000)} 1 0">${free > 0 ? L('livre', 'free') : ''}</div>` : ''}<i class="hd"></i></div>`);
}

const TYPE = { hdmi: 'HDMI', ndi: 'NDI', web: L('Rede', 'Network') };
function outStatus(o) {
  const s = (A && A.status[o.id]) || { state: 'off' };
  if (o.type === 'web') return ['ok', `/out/${S.cfg.outputs.indexOf(o) + 1}`];
  if (!o.on) return ['', L('Desligada', 'Off')];
  if (s.state === 'on' && o.type === 'ndi') return ['ok', s.viewers ? L(`No ar, ${s.viewers} a receber`, `On air, ${s.viewers} receiving`) : L('No ar, ninguém a receber', 'On air, nobody receiving')];
  if (s.state === 'on') { const d = A.displays.find(x => x.id === s.display); return ['ok', L('No ar', 'On air') + (d ? L(`, ecrã ${d.n}`, `, display ${d.n}`) : '')]; }
  if (s.state === 'nodisplay') return ['bad', L('À espera: liga o 2.º ecrã ou escolhe um nas definições', 'Waiting: connect a second display or choose one in the settings')];
  if (s.state === 'error') return ['bad', s.error === 'NO_NDI' ? L('Faltam as NDI Tools neste PC', 'NDI Tools are missing on this PC') : s.error];
  return ['', L('A ligar', 'Starting')];
}
const sources = sel => opt('sel', L('Timer selecionado', 'Selected timer'), sel) + S.cfg.timers.map(t => opt(t.id, t.name, sel)).join('') + opt('all', L('Todos os timers', 'All timers'), sel);
const stages = {};
function drawOuts() {
  put('#outs', `<div class="row"><h2 class="sp">${L('Saídas', 'Outputs')}</h2><button class="btn ic ${S.cfg.outputs.length && S.cfg.outputs.every(o => S.rt.black[o.id]) ? 'on' : ''}" data-run="black" title="${L('Preto em todas', 'All to black')}">${ic('black')}</button><button class="btn ic" data-run="flash" title="${L('Piscar todas', 'Flash all')}">${ic('flash')}</button><button class="btn ic" data-page="outputs" title="${L('Configurar saídas', 'Set up outputs')}">${ic('gear')}</button></div>` +
    S.cfg.outputs.map(o => { const [k, m] = outStatus(o); return `<div class="out"><div class="pv" data-out="${o.id}"></div><div style="min-width:0"><div class="nm" title="${TYPE[o.type]}">${ic(o.type)}<span>${esc(o.name)}</span></div><div class="st ${k}">${esc(m)}</div></div>
      ${o.type === 'web' ? '<span></span>' : `<button class="sw${o.on ? ' on' : ''}${o.on && k === 'bad' ? ' warn' : ''}" role="switch" aria-checked="${!!o.on}" aria-label="${esc(o.name)}" data-onoff="${o.id}"></button>`}
      <div class="ct"><select data-route="${o.id}" aria-label="Timer">${sources(o.source)}</select><select data-lay="${o.id}" aria-label="${L('Modelo', 'Layout')}" ${o.source === 'all' ? 'disabled' : ''}>${opt('auto', L('Modelo do timer', 'Timer’s layout'), o.layout)}${Object.entries(LAYOUTS()).map(([a, b]) => opt(a, b, o.layout)).join('')}</select>
      <button class="btn ic${S.rt.black[o.id] ? ' on' : ''}" data-black="${o.id}" title="${L('Preto', 'Black')}">${ic('black')}</button></div></div>`; }).join('') || `<p class="mu">${L('Ainda não há saídas.', 'There are no outputs yet.')} <button class="btn" data-page="outputs">${L('Criar saída', 'Add output')}</button></p>`);
}

const draft = { text: '', target: 'all', pos: 'bar', color: '#ffffff', blink: false };
function drawMsgs() {
  const on = S.rt.msgs || [];
  put('#msgs', `<div class="row"><h2 class="sp">${L('Mensagens', 'Messages')}</h2>${on.length ? `<button class="btn on" data-run="messageClear">${ic('messageoff')}${L('Tirar do ecrã', 'Take off screen')}</button>` : ''}<button class="btn ic" data-page="messages" title="${L('Mensagens rápidas', 'Quick messages')}">${ic('gear')}</button></div>
    <div class="msgbox"><textarea rows="2" data-draft="text" placeholder="${L('Escreve uma mensagem para o palco', 'Write a message for the stage')}">${esc(draft.text)}</textarea>
    <div class="row"><select data-draft="target" style="flex:1">${opt('all', L('Todas as saídas', 'All outputs'), draft.target)}${S.cfg.outputs.map(o => opt(o.id, o.name, draft.target)).join('')}</select><select data-draft="pos" style="flex:1">${opt('bar', L('Com o timer', 'With the timer'), draft.pos)}${opt('full', L('Ecrã inteiro', 'Full screen'), draft.pos)}</select></div>
    <div class="row"><input type="color" data-draft="color" value="${draft.color}" aria-label="${L('Cor', 'Colour')}"><label class="ck sp"><input type="checkbox" data-draft="blink"${draft.blink ? ' checked' : ''}>${L('A piscar', 'Blinking')}</label><button class="btn main" data-act="send">${ic('message')}${L('Enviar', 'Send')}</button></div>
    <div class="quick">${S.cfg.messages.map(m => { const k = on.some(x => x.from === m.id); return `<button data-quick="${m.id}" class="${k ? 'on' : ''}" style="--k:${m.color};--ki:${Stage.ink(m.color)}"><i></i>${esc(m.text)}</button>`; }).join('')}</div></div>`);
}

function draw() {
  if (!S) return;
  document.documentElement.lang = S.cfg.lang; TYPE.web = L('Rede', 'Network');
  drawTop(); drawTimers(); drawDeck(); drawOuts(); drawMsgs();
  if (window.drawSettings) drawSettings();
}

/* ---------- running times and previews ---------- */
let big = null;
function tick() {
  if (!S) return;
  const c = link.clock();
  const h = $('#hour'); if (h) { const x = Core.clock(c.wall); if (h.textContent !== x) h.textContent = x; }
  for (const e of document.querySelectorAll('.tcard')) {
    const t = S.cfg.timers.find(x => x.id === e.dataset.t); if (!t) continue;
    const v = Core.view(t, S.rt.timers[t.id], S.cfg, c.now, c.wall);
    const tt = e.querySelector('.tt'); if (tt.textContent !== v.text) tt.textContent = v.text;
    e.classList.toggle('run', v.st === 'run'); e.style.setProperty('--c', v.color);
    const go = e.querySelector('.go'), k = t.mode === 'clock' ? 'clock' : v.st === 'run' ? 'pause' : 'play'; if (go._k !== k) { go._k = k; go.innerHTML = ic(k); }
    e.querySelector('.ln').style.transform = `scaleX(${v.mode === 'up' && !v.unlimited ? 1 - v.frac : v.frac})`;
  }
  const t = cur(), v = Core.view(t, S.rt.timers[t.id], S.cfg, c.now, c.wall);
  if (v.sub) {
    const hd = $('#tape .hd'), pc = document.querySelectorAll('#tape .pc')[v.sub.index];
    if (hd && pc) { const s = v.subs[v.sub.index], f = v.st === 'idle' ? 0 : Math.min(1, (s.used || 0) / Math.max(1, s.dur, s.used || 0)); hd.style.left = pc.offsetLeft + pc.offsetWidth * f + 'px'; }
    const sl = $('#subs .slack'); if (sl) { const m = Math.round(v.slack / 1000), x = Math.abs(m) < 1 ? L('Certo à hora', 'Right on time') : m > 0 ? L('Folga de ', 'Spare time ') + T(m) : L('Vai acabar atrasado ', 'Will run late by ') + T(m); if (sl.textContent !== x) { sl.textContent = x; sl.className = 'slack num ' + (m < 0 ? 'neg' : 'pos'); } }
    document.querySelectorAll('#subs tr[data-sub]').forEach((r, i) => {
      const s = v.subs[i]; if (!s) return; r.className = s.state === 'ready' ? '' : s.state;
      const u = s.used == null ? '' : Math.floor(s.used / 1000), d = s.dur / 1000, ad = Math.round(d - t.subs[i].dur);
      const x = u === '' ? (ad ? L('fica com ', 'now ') + T(d) : '') : L('usou ', 'used ') + T(u) + (u > d ? ` (+${T(u - d)})` : '');
      const e = r.querySelector('.us'); if (e.textContent !== x) e.textContent = x;
    });
    // a speaker over time makes the tape longer: refresh it now and then
    if (v.st === 'run' && v.sub.over && Math.floor(c.now / 2000) !== tick.t) { tick.t = Math.floor(c.now / 2000); drawTape(t, t.lights || S.cfg.lights); }
  }
  if (!big) big = new Stage($('#big'), {});
  big.data(S); big.draw(c.now, c.wall);
  for (const e of document.querySelectorAll('[data-out]')) { if (!e._s || e._s.o.out !== e.dataset.out) e._s = new Stage(e, { out: e.dataset.out, alpha: false }); e._s.data(S); e._s.draw(c.now, c.wall); }
  if (window.tickSettings) tickSettings(c);
}
setInterval(tick, 80);

/* ---------- actions ---------- */
const patchTimer = (data, id) => run('timerSet', { timer: id || S.cfg.selected, data });
function subsEdit(fn) { const t = cur(), a = JSON.parse(JSON.stringify(t.subs)); fn(a); t.subs = a; return patchTimer({ subs: a }); } // kept here at once, so that a second edit right after does not undo this one
const ACT = {
  timerAdd: () => run('timerAdd').then(() => setTimeout(() => { const n = $('#deckhead .name'); if (n) { n.focus(); n.select(); } }, 60)),
  timerDel: () => { const t = cur(); if ((S.rt.timers[t.id] || {}).st === 'run' && !confirm(L(`O timer "${t.name}" está a correr. Apagar na mesma?`, `The timer "${t.name}" is running. Delete it anyway?`))) return; run('timerDel', { timer: t.id }); },
  timerLights: () => openLights(),
  subAdd: () => {
    const t = cur(), n = t.subs.length, room = t.dur - t.subs.reduce((a, s) => a + s.dur, 0);
    subsEdit(a => a.push({ name: L('Orador', 'Speaker') + ' ' + (n + 1), dur: room > 0 ? Math.min(room, n ? a[n - 1].dur : 600) : 300 })).then(() => setTimeout(() => { const x = document.querySelectorAll('#subs .nm'); const l = x[x.length - 1]; if (l) { l.focus(); l.select(); } }, 60));
  },
  send: () => run('message', Object.assign({}, draft)).then(r => { if (r.ok) { draft.text = ''; const x = document.querySelector('[data-draft=text]'); if (x) x.value = ''; $('#msgs')._html = null; drawMsgs(); } }),
  updateNow: () => { const live = Object.values(S.rt.timers).some(r => r.st === 'run') || S.cfg.outputs.some(o => o.on && o.type !== 'web'); if (live && !confirm(L('A app fecha e as saídas desligam-se durante a instalação. Instalar agora?', 'The app closes and the outputs go off while it installs. Install now?'))) return; cmd('updateInstall'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-t],a'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (b.tagName === 'BUTTON') b.blur(); // so that Space keeps meaning start / pause
  if (d.page) return openSettings(d.page);
  if (d.cmd) return cmd(d.cmd).then(r => { if (r.file) toast(L('Feito: ', 'Done: ') + r.file); });
  if (d.act && ACT[d.act]) return ACT[d.act](b);
  if (d.run) return run(d.run, d.timer ? { timer: d.timer } : {});
  if (d.add) return run('add', { sec: +d.add });
  if (d.preset) { const r = S.rt.timers[S.cfg.selected]; if (r && r.st === 'run' && !confirm(L('O timer está a correr. Trocar o tempo e voltar ao início?', 'The timer is running. Change the time and go back to the start?'))) return; return run('preset', { index: +d.preset }); }
  if (d.goto) return run('goto', { sub: d.goto });
  if (d.sdel) return subsEdit(a => a.splice(a.findIndex(s => s.id === d.sdel), 1));
  if (d.big) return patchTimer({ big: d.big });
  if (d.onoff) return run('outputOn', { output: d.onoff });
  if (d.black) return run('black', { output: d.black });
  if (d.quick) { if (b.classList.contains('on')) return run('messageClear'); return run('message', { id: d.quick, target: draft.target }); }
  if (d.t) return run('select', { timer: d.t });
});
document.addEventListener('input', e => { const k = e.target.dataset.draft; if (k) draft[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
document.addEventListener('change', e => {
  const x = e.target, d = x.dataset, bad = () => { toast(explain('invalid time')); const s = x.closest('#deckhead,#subs,#page,#dialog>div'); if (s) { const p = s.id ? s : s.parentNode; p._html = null; } x.blur(); draw(); };
  const tm = () => { const s = Core.parseTime(x.value); if (s === null) bad(); return s; };
  if (d.set) return run('config', { data: { [d.set]: x.value } });
  if (d.tset) return patchTimer({ [d.tset]: x.value });
  if (d.tck) return patchTimer({ [d.tck]: x.checked });
  if (d.time) { if (x.value.trim() === '' && cur().mode === 'up') return patchTimer({ dur: 0 }); const s = tm(); if (s !== null) { run('set', { time: s, scope: 'total' }); x.value = T(s); } return; }
  if (d.sname) return subsEdit(a => { a.find(s => s.id === d.sname).name = x.value; });
  if (d.sdur) { const s = tm(); if (s !== null) { x.value = T(s); subsEdit(a => { a.find(q => q.id === d.sdur).dur = s; }); } return; }
  if (d.route) { run('route', { output: d.route, timer: x.value }); return x.blur(); }
  if (d.lay) { run('layout', { output: d.lay, layout: x.value }); return x.blur(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('input[type=text],input[type=number],input[type=password]')) e.target.blur();
  if (e.key === 'Enter' && e.target.dataset.draft === 'text' && !e.shiftKey) { e.preventDefault(); e.target.blur(); ACT.send(); }
});

/* drag to reorder timers and speakers */
let drag = null;
document.addEventListener('dragstart', e => { const c = e.target.closest && (e.target.closest('.tcard') || e.target.closest('tr[data-sub]')); if (c) { drag = c; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); } });
document.addEventListener('dragover', e => { const c = drag && e.target.closest(drag.matches('.tcard') ? '.tcard' : 'tr[data-sub]'); document.querySelectorAll('.drop').forEach(x => x.classList.toggle('drop', x === c)); if (c) { c.classList.add('drop'); e.preventDefault(); } });
document.addEventListener('drop', e => {
  const c = drag && e.target.closest(drag.matches('.tcard') ? '.tcard' : 'tr[data-sub]'); document.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
  if (c && c !== drag) { e.preventDefault(); if (drag.dataset.t) run('timerMove', { timer: drag.dataset.t, to: +c.dataset.i }); else { const a = +drag.dataset.i, b = +c.dataset.i; subsEdit(x => x.splice(b, 0, x.splice(a, 1)[0])); } }
  drag = null;
});

/* ---------- keyboard ---------- */
const keyOf = e => (/^(Control|Shift|Alt|Meta)/.test(e.code) ? '' : (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code);
const keyName = k => (k || '').replace(/Key([A-Z])$/, '$1').replace(/Digit(\d)$/, '$1').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('Space', L('Espaço', 'Space')).replace('Escape', 'Esc').replace(/\+/g, ' + ');
document.addEventListener('keydown', e => {
  if (!S || e.repeat && !/^Arrow(Up|Down)$/.test(e.code)) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  if (!$('#dialog').hidden) { if (e.code === 'Escape') closeDialog(); return; }
  if (!$('#settings').hidden) { if (e.code === 'Escape' && !window.recording) closeSettings(); return; }
  const k = keyOf(e), name = Object.keys(S.cfg.keys).find(n => S.cfg.keys[n] === k);
  if (!name || !ACTIONS[name]) return;
  e.preventDefault();
  const [c, a] = ACTIONS[name](S.cfg);
  if (c === 'preset') { if (S.cfg.presets[a.index - 1]) { const b = document.querySelector(`[data-preset="${a.index}"]`); if (b) b.click(); } return; }
  run(c, a);
});

link.onstate = s => { S = s; draw(); };
api.on('app', a => { A = a; draw(); });
api.app().then(a => { A = a; draw(); });
Stage.ready.then(() => tick());
