/* TIMER EVENTS — settings pages and the traffic-light editor. */
'use strict';
let page = null, ipPick = 0; window.recording = null;
const PAGES = () => ({
  general: L('Geral', 'General'), looks: L('Aspeto do timer', 'Timer look'), lights: L('Semáforo', 'Traffic light'), presets: L('Tempos rápidos', 'Quick times'), messages: L('Mensagens', 'Messages'),
  outputs: L('Saídas', 'Outputs'), net: L('Rede e telemóvel', 'Network and phone'), companion: 'Companion', keys: L('Atalhos', 'Shortcuts'), updates: L('Atualizações', 'Updates'), about: L('Sobre', 'About'),
});
const head = (t, p) => `<h1>${t}</h1><p class="lead">${p}</p>`;
const field = (name, html, small) => `<div class="f"><span>${name}</span><div>${html}${small ? `<small>${small}</small>` : ''}</div></div>`;
const check = (attr, on, txt) => `<label class="ck"><input type="checkbox" ${attr}${on ? ' checked' : ''}>${txt}</label>`;
const base = () => { const n = A.net, i = n.ips[Math.min(ipPick, n.ips.length - 1)]; return 'http://' + (i ? i.ip : 'localhost') + ':' + n.port; };

/* ---------- traffic-light editor (the general one, and one per timer) ---------- */
function lightsEditor(Lt, durSec) {
  const sec = Lt.unit === 'sec';
  const name = (s, i) => (i === 0 ? L('Desde o início', 'From the start') : +s.at === 0 ? L('Quando o tempo acaba', 'When time is up') : L('Quando faltar', 'When this is left'));
  return `<div class="zone" style="background:${zones(Lt, durSec)}"></div>
    <div class="row" style="margin-bottom:10px"><div class="seg"><button data-lunit="pct" class="${sec ? '' : 'on'}">${L('Em percentagem', 'By percentage')}</button><button data-lunit="sec" class="${sec ? 'on' : ''}">${L('Em tempo', 'By time')}</button></div><span class="sp"></span>${check('data-lgrad', Lt.gradual, L('Mudar a cor aos poucos', 'Change colour gradually'))}</div>
    ${Lt.stages.map((s, i) => `<div class="stage-row"><input type="color" data-lcol="${i}" value="${s.color}" aria-label="${L('Cor', 'Colour')}"><span>${name(s, i)}</span>${i === 0 || +s.at === 0 ? '<span></span>' : `<span class="row"><input type="text" class="num" data-lat="${i}" style="width:84px;text-align:center" value="${sec ? T(s.at) : s.at}">${sec ? '' : '%'}</span>`}${check(`data-lblink="${i}"`, s.blink, L('A piscar', 'Blinking'))}${i === 0 || +s.at === 0 ? '<span></span>' : `<button class="btn quiet ic bad" data-ldel="${i}" title="${L('Retirar cor', 'Remove colour')}">${ic('close')}</button>`}</div>`).join('')}
    <div class="row" style="margin-top:10px"><button class="btn" data-ladd>${ic('plus')}${L('Cor', 'Colour')}</button><button class="btn quiet" data-lreset>${L('Voltar ao verde, amarelo e vermelho', 'Back to green, amber and red')}</button></div>`;
}
function lightsTarget(el) {
  const own = !!el.closest('#dialog'), t = cur();
  const val = JSON.parse(JSON.stringify((own && t.lights) || S.cfg.lights));
  const save = v => { const first = v.stages.shift(); v.stages.sort((a, b) => b.at - a.at); v.stages.unshift(first); return own ? patchTimer({ lights: v }) : run('config', { data: { lights: v } }); };
  return { val, save, dur: t.subs.length ? t.subs[0].dur : t.dur || 900 };
}
function openLights() { $('#dialog').hidden = false; drawDialog(); }
function closeDialog() { $('#dialog').hidden = true; }
function drawDialog() {
  if ($('#dialog').hidden) return; const t = cur();
  put('#dialog', `<div><h1>${L('Semáforo de', 'Traffic light for')} ${esc(t.name)}</h1>
    <div class="row" style="margin-bottom:16px"><div class="seg"><button data-own="0" class="${t.lights ? '' : 'on'}">${L('Igual ao geral', 'Same as the general one')}</button><button data-own="1" class="${t.lights ? 'on' : ''}">${L('Só para este timer', 'Just for this timer')}</button></div></div>
    ${t.lights ? lightsEditor(t.lights, t.subs.length ? t.subs[0].dur : t.dur) : `<div class="zone" style="background:${zones(S.cfg.lights, t.dur)}"></div>`}
    <h2 style="margin:22px 0 8px">${L('Quando o tempo acaba', 'When time is up')}</h2><div class="seg"><button data-over="count" class="${t.over !== 'hold' ? 'on' : ''}">${L('Continuar a contar (+00:30)', 'Keep counting (+00:30)')}</button><button data-over="hold" class="${t.over === 'hold' ? 'on' : ''}">${L('Parar em 00:00', 'Stop at 00:00')}</button></div>
    <div class="row" style="margin-top:22px"><span class="sp"></span><button class="btn main" data-close>${L('Fechar', 'Close')}</button></div></div>`);
}

/* ---------- pages ---------- */
const P = {
  general: c => head(L('Geral', 'General'), L('Idioma, arranque e ficheiros de evento.', 'Language, start-up and event files.')) +
    field(L('Idioma', 'Language'), `<div class="seg"><button data-lang="pt" class="${c.lang === 'pt' ? 'on' : ''}">Português</button><button data-lang="en" class="${c.lang === 'en' ? 'on' : ''}">English</button></div>`) +
    field(L('Ao abrir a app', 'When the app opens'), check('data-cfg="openOutputs"', c.openOutputs, L('Voltar a ligar as saídas que estavam no ar', 'Turn the outputs that were on back on'))) +
    field(L('Evento', 'Event'), `<button class="btn" data-cmd="eventSave">${ic('save')}${L('Guardar evento', 'Save event')}</button><button class="btn" data-cmd="eventOpen">${ic('open')}${L('Abrir evento', 'Open event')}</button>`, L('O ficheiro leva os timers, oradores, saídas, mensagens, tempos rápidos e cores. Abrir um evento nunca liga saídas sozinho.', 'The file holds the timers, speakers, outputs, messages, quick times and colours. Opening an event never turns outputs on by itself.')),
  looks: c => { const k = c.look; return head(L('Aspeto do timer', 'Timer look'), L('Carrega num modelo para o usar no timer selecionado. Cada saída também pode ter o seu.', 'Click a layout to use it for the selected timer. Each output can also have its own.')) +
    `<div class="lay">${Object.entries(LAYOUTS()).map(([id, n]) => `<button data-model="${id}" class="${cur().layout === id ? 'on' : ''}"><div class="pv" data-demo="${id}"></div>${n}</button>`).join('')}</div><h3>${L('Para todos os timers', 'For every timer')}</h3>` +
    field(L('Letra dos números', 'Number font'), `<select data-look="font">${opt('barlow', L('Sinalética', 'Signage'), k.font)}${opt('led', 'LED', k.font)}${opt('mono', 'Mono', k.font)}${opt('black', L('Grossa', 'Heavy'), k.font)}</select>`) +
    field(L('Fundo', 'Background'), `<input type="color" data-look="bg" value="${k.bg}">`) + field(L('Brilho', 'Glow'), check('data-look="glow"', k.glow, L('Números com brilho à volta', 'Numbers with a glow around them'))) +
    field(L('Relógio', 'Clock'), `<input type="color" data-look="clockColor" value="${k.clockColor}">` + check('data-look="clockSecs"', k.clockSecs, L('Mostrar segundos', 'Show seconds'))); },
  lights: c => head(L('Semáforo', 'Traffic light'), L('A cor do timer conforme o tempo que falta. Vale para todos, menos para os timers com semáforo próprio.', 'The timer’s colour according to the time left. It applies to every timer except those with their own light.')) + lightsEditor(c.lights, cur().dur),
  presets: c => head(L('Tempos rápidos', 'Quick times'), L('Os botões de tempo por baixo do timer. Os primeiros nove têm atalho no teclado (1 a 9) e botão no Companion.', 'The time buttons under the timer. The first nine have a keyboard shortcut (1 to 9) and a Companion button.')) +
    `<div class="chips">${c.presets.map((p, i) => `<span class="row" style="gap:2px"><input type="text" class="num" data-pre="${i}" value="${T(p)}" style="width:92px;text-align:center"><button class="btn quiet ic bad" data-predel="${i}" title="${L('Retirar', 'Remove')}">${ic('close')}</button></span>`).join('')}<button class="btn" data-preadd>${ic('plus')}${L('Tempo', 'Time')}</button></div><p class="mu">${L('Escreve 15 para 15 minutos, 5:30 ou 45s.', 'Type 15 for 15 minutes, 5:30 or 45s.')}</p>
    <h3>${L('Botões de acertar o tempo', 'Adjust buttons')}</h3>` + field(L('Passo pequeno', 'Small step'), `<input type="text" data-step="0" value="${T(c.steps[0])}" style="width:92px;text-align:center">`) + field(L('Passo grande', 'Large step'), `<input type="text" data-step="1" value="${T(c.steps[1])}" style="width:92px;text-align:center">`),
  messages: c => head(L('Mensagens', 'Messages'), L('Mensagens prontas a enviar com um toque, no painel, no telemóvel ou no Companion. As cinco primeiras podem ter atalho no teclado.', 'Messages ready to send with one press, from the panel, the phone or Companion. The first five can have a keyboard shortcut.')) +
    c.messages.map((m, i) => `<div class="row" style="margin:7px 0"><input type="color" data-mk="color" data-mi="${i}" value="${m.color}"><input type="text" data-mk="text" data-mi="${i}" value="${esc(m.text)}" style="flex:1"><select data-mk="pos" data-mi="${i}">${opt('bar', L('Com o timer', 'With the timer'), m.pos)}${opt('full', L('Ecrã inteiro', 'Full screen'), m.pos)}</select>${check(`data-mk="blink" data-mi="${i}"`, m.blink, L('A piscar', 'Blinking'))}<select data-mk="secs" data-mi="${i}">${[[0, L('Até tirar', 'Until removed')], [5, '5 s'], [10, '10 s'], [20, '20 s'], [60, '1 min']].map(([a, b]) => opt(a, b, m.secs)).join('')}</select><button class="btn quiet ic bad" data-mdel="${i}" title="${L('Retirar', 'Remove')}">${ic('close')}</button></div>`).join('') + `<button class="btn" data-madd style="margin-top:8px">${ic('plus')}${L('Mensagem', 'Message')}</button>`,
  outputs: c => head(L('Saídas', 'Outputs'), L('Cada saída mostra o timer que escolheres. Podes ter as que quiseres ao mesmo tempo, e todas se abrem também num browser da rede.', 'Each output shows the timer you choose. You can have as many as you like at once, and every one also opens in a browser on the network.')) +
    `<div class="row" style="margin-bottom:16px"><button class="btn" data-oadd="hdmi">${ic('hdmi')}${L('Nova HDMI', 'New HDMI')}</button><button class="btn" data-oadd="ndi">${ic('ndi')}${L('Nova NDI', 'New NDI')}</button><button class="btn" data-oadd="web">${ic('web')}${L('Nova de rede', 'New network')}</button><span class="sp"></span><button class="btn" data-cmd="identify">${L('Mostrar o número em cada ecrã', 'Show the number on each display')}</button></div>` +
    (c.outputs.some(o => o.type === 'ndi') && A && !A.ndi ? `<p class="obox">${L('Para as saídas NDI, instala as NDI Tools neste PC e volta a abrir a app.', 'For NDI outputs, install NDI Tools on this PC and open the app again.')} <button class="btn" data-url="https://ndi.video/tools/">ndi.video/tools</button></p>` : '') +
    c.outputs.map((o, i) => { const s = (k, t) => check(`data-oshow="${k}" data-o="${o.id}"`, o.show[k], t), a = `data-o="${o.id}"`; const [k, m] = outStatus(o); return `<div class="obox"><div class="row">${ic(o.type)}<input type="text" data-ok="name" ${a} value="${esc(o.name)}" style="font-weight:700;width:240px"><span class="out" style="display:block;padding:0;border:0"><span class="st ${k}">${o.type === 'web' ? '' : esc(m)}</span></span><span class="sp"></span>${o.type === 'web' ? '' : `<button class="sw${o.on ? ' on' : ''}" role="switch" aria-checked="${!!o.on}" aria-label="${esc(o.name)}" data-onoff="${o.id}"></button>`}<button class="btn quiet ic bad" data-odel="${o.id}" title="${L('Apagar saída', 'Delete output')}">${ic('trash')}</button></div>` +
      field('Timer', `<select data-route="${o.id}">${sources(o.source)}</select><select data-lay="${o.id}" ${o.source === 'all' ? 'disabled' : ''}>${opt('auto', L('Modelo do timer', 'Timer’s layout'), o.layout)}${Object.entries(LAYOUTS()).map(([x, y]) => opt(x, y, o.layout)).join('')}</select>`) +
      (o.type === 'hdmi' ? field(L('Ecrã', 'Display'), `<select data-ok="display" ${a}>${opt('auto', L('O primeiro livre, sem ser o principal', 'The first free one, not the main one'), o.display)}${(A ? A.displays : []).map(d => opt(d.id, `${d.n}: ${d.name || L('Ecrã', 'Display')} ${d.w}×${d.h}${d.primary ? L(' (principal)', ' (main)') : ''}`, o.display)).join('')}${o.display !== 'auto' && A && !A.displays.some(d => d.id === o.display) ? opt(o.display, L('Ecrã desligado', 'Disconnected display'), o.display) : ''}</select>`, A && A.displays.some(d => d.primary && d.id === o.display) ? L('Vai tapar este painel. Para fechar, carrega em Esc.', 'It will cover this panel. Press Esc to close it.') : '') : '') +
      (o.type === 'ndi' ? field(L('Imagem', 'Picture'), `<select data-ok="res" ${a}>${[['1920x1080', '1920×1080'], ['1280x720', '1280×720'], ['3840x2160', '3840×2160 (4K)'], ['1080x1920', L('1080×1920 (ao alto)', '1080×1920 (portrait)')]].map(([x, y]) => opt(x, y, o.res)).join('')}</select><select data-ok="fps" ${a}>${[25, 30, 50, 60].map(x => opt(x, x + ' fps', o.fps)).join('')}</select>`) : '') +
      (o.type !== 'hdmi' ? field(L('Transparência', 'Transparency'), check(`data-ok="alpha" ${a}`, o.alpha, L('Fundo transparente, para pôr por cima de vídeo', 'Transparent background, to go over video'))) : '') +
      field(L('Mostrar', 'Show'), s('title', L('Nome', 'Name')) + s('sub', L('Tempo total', 'Total time')) + s('next', L('A seguir', 'Next')) + s('bar', L('Barra', 'Bar')) + s('clock', L('Horas', 'Time of day'))) +
      field(L('Endereço na rede', 'Network address'), `<code>${base()}/out/${i + 1}</code>`) + '</div>'; }).join(''),
  net: c => { const n = A.net; return head(L('Rede e telemóvel', 'Network and phone'), L('Abre as saídas em tablets, no vMix ou no OBS, e controla os timers pelo telemóvel. Tudo dentro da rede do evento, sem internet.', 'Open the outputs on tablets, in vMix or OBS, and control the timers from a phone. All inside the event’s network, with no internet.')) +
    (n.on ? '' : `<p class="obox" style="color:var(--stop)">${n.error === 'EADDRINUSE' ? L(`A porta ${n.port} está a ser usada por outro programa. Escolhe outra.`, `Port ${n.port} is in use by another program. Choose another one.`) : esc(n.error)}</p>`) +
    (n.ips.length > 1 ? field(L('Placa de rede', 'Network card'), `<select data-ip>${n.ips.map((x, i) => opt(i, `${x.ip} (${x.name})`, ipPick)).join('')}</select>`, L('Muda só os endereços que aparecem aqui. A app responde em todas as placas.', 'Only changes the addresses shown here. The app answers on every card.')) : '') +
    `<h3>${L('Comando no telemóvel', 'Phone remote')}</h3><div class="row" style="gap:22px;align-items:flex-start"><div class="qr" data-qr="${base()}/remote"></div><div><p style="margin-top:0">${L('Liga o telemóvel à mesma rede e lê o código.', 'Put the phone on the same network and scan the code.')}</p><code>${base()}/remote</code><p class="mu">${L('Ligados agora: ', 'Connected now: ')}${n.peers.remote} ${L('telemóveis', 'phones')}, ${n.peers.output} ${L('ecrãs', 'screens')}</p></div></div>
    <h3>${L('Saídas no browser', 'Outputs in a browser')}</h3>${c.outputs.map((o, i) => `<div class="url"><span>${esc(o.name)}</span><code>${base()}/out/${i + 1}</code><button class="btn" data-copy="${base()}/out/${i + 1}">${ic('copy')}${L('Copiar', 'Copy')}</button></div>`).join('')}<h3>${L('Ligação', 'Connection')}</h3>` +
    field(L('Porta', 'Port'), `<input type="number" data-net="port" min="1024" max="65535" value="${c.net.port}" style="width:110px">`) + field('PIN', `<input type="text" data-net="pin" maxlength="12" value="${esc(c.net.pin)}" placeholder="${L('sem PIN', 'no PIN')}" style="width:150px">`, L('Com PIN, só controla os timers quem o souber (telemóvel, Companion e HTTP). Ver as saídas não precisa de PIN.', 'With a PIN, only those who know it can control the timers (phone, Companion and HTTP). Viewing the outputs needs no PIN.')); },
  companion: c => head('Companion', L('Botões com imagem, cor do semáforo e tempo a correr, para Stream Deck e outros.', 'Buttons with images, traffic-light colour and running time, for Stream Deck and others.')) +
    field(L('Estado', 'Status'), `<span class="pill ${A.net.peers.companion ? 'ok' : ''}">${A.net.peers.companion ? L('Companion ligado', 'Companion connected') : L('À espera do Companion', 'Waiting for Companion')}</span>`) +
    `<h3>${L('Ligar pela primeira vez', 'Connecting for the first time')}</h3><ol class="steps">
      <li>${L('Guarda o módulo', 'Save the module')} <button class="btn" data-cmd="companionSave">${ic('save')}${L('Guardar módulo', 'Save module')}</button></li>
      <li>${L('No Companion (versão 4 ou mais recente), abre <b>Modules</b> e carrega em <b>Import module package</b>. Escolhe o ficheiro que guardaste.', 'In Companion (version 4 or newer), open <b>Modules</b> and press <b>Import module package</b>. Choose the file you saved.')}</li>
      <li>${L('Em <b>Connections</b>, acrescenta <b>TIMER EVENTS</b> e escreve:', 'In <b>Connections</b>, add <b>TIMER EVENTS</b> and type:')} <br>IP <code>${esc((A.net.ips[ipPick] || { ip: '127.0.0.1' }).ip)}</code> ${L('porta', 'port')} <code>${A.net.port}</code>${c.net.pin ? ` PIN <code>${esc(c.net.pin)}</code>` : ''}<br><span class="mu">${L('Se o Companion estiver neste PC, usa 127.0.0.1.', 'If Companion runs on this PC, use 127.0.0.1.')}</span></li>
      <li>${L('Em <b>Buttons</b>, separador <b>Presets</b>, arrasta os botões para as teclas. Já vêm com imagem e com os nomes dos teus timers.', 'In <b>Buttons</b>, tab <b>Presets</b>, drag the buttons onto the keys. They come with images and with the names of your timers.')}</li></ol>
    <h3>HTTP</h3><p class="mu" style="max-width:64ch">${L('Sem o módulo, qualquer programa pode controlar a app com um endereço. Exemplos:', 'Without the module, any program can control the app with an address. Examples:')}</p>
    ${['/api/toggle?timer=1', '/api/preset?timer=1&time=15', '/api/add?timer=1&sec=60', '/api/next?timer=1', '/api/route?output=2&timer=1', '/api/message?text=' + encodeURIComponent(L('Terminar', 'Wrap up')), '/api/state'].map(x => `<div style="margin:6px 0"><code>${base()}${esc(x)}</code></div>`).join('')}`,
  keys: c => { const N = { toggle: L('Iniciar ou pausar', 'Start or pause'), reset: L('Repor', 'Reset'), next: L('Orador seguinte', 'Next speaker'), prev: L('Orador anterior', 'Previous speaker'), addSmall: '+ ' + Core.fmtShort(c.steps[0]), subSmall: '− ' + Core.fmtShort(c.steps[0]), addBig: '+ ' + Core.fmtShort(c.steps[1]), subBig: '− ' + Core.fmtShort(c.steps[1]), timerNext: L('Selecionar o timer seguinte', 'Select the next timer'), timerPrev: L('Selecionar o timer anterior', 'Select the previous timer'), black: L('Preto em todas as saídas', 'All outputs to black'), flash: L('Piscar as saídas', 'Flash the outputs'), clearMsg: L('Tirar a mensagem', 'Take the message off') };
    const nm = k => N[k] || (/^preset(\d)/.test(k) ? (c.presets[+k.slice(6) - 1] ? L('Tempo rápido ', 'Quick time ') + Core.fmtShort(c.presets[+k.slice(6) - 1]) : '') : c.messages[+k.slice(7) - 1] ? L('Mensagem: ', 'Message: ') + c.messages[+k.slice(7) - 1].text : '');
    const bt = (w, k) => `<button class="key${recording === w + k ? ' rec' : ''}${w === 'globalKeys:' && A && A.keyErrors.includes(k) ? ' bad' : ''}" data-key="${w + k}">${recording === w + k ? L('Carrega na tecla', 'Press the key') : esc(keyName(c[w.slice(0, -1)][k]))}</button>`;
    return head(L('Atalhos', 'Shortcuts'), L('Clica num atalho e carrega na tecla nova. Backspace apaga. Os da coluna "Sempre" funcionam mesmo com outro programa à frente, por exemplo o PowerPoint: usa combinações como Ctrl + Alt + F1.', 'Click a shortcut and press the new key. Backspace removes it. Those in the "Always" column work even with another program in front, PowerPoint for example: use combinations such as Ctrl + Alt + F1.')) +
      `<div class="keys"><b></b><b>${L('Nesta janela', 'In this window')}</b><b>${L('Sempre', 'Always')}</b>${Object.keys(ACTIONS).filter(nm).map(k => `<span>${esc(nm(k))}</span>${bt('keys:', k)}${bt('globalKeys:', k)}`).join('')}</div>${A && A.keyErrors.length ? `<p style="color:var(--stop)">${L('Os atalhos a vermelho já estão a ser usados por outro programa.', 'The shortcuts in red are already used by another program.')}</p>` : ''}`; },
  updates: c => { const u = A.update, st = { idle: '', dev: L('Esta cópia corre a partir do código e não se atualiza.', 'This copy runs from source and does not update.'), checking: L('A procurar', 'Checking'), latest: L('Tens a versão mais recente.', 'You have the latest version.'), available: L('Há a versão ', 'There is version ') + u.version, downloading: L('A descarregar ', 'Downloading ') + u.percent + '%', ready: L('Pronta a instalar', 'Ready to install'), error: L('Não foi possível procurar atualizações. Vê se há internet.', 'Could not check for updates. See if there is an internet connection.') }[u.state];
    return head(L('Atualizações', 'Updates'), L('As versões novas vêm do GitHub, as mesmas que o ShowKit instala.', 'New versions come from GitHub, the same ones that ShowKit installs.')) + field(L('Versão instalada', 'Installed version'), `<b class="num">${A.version}</b>`) + field(L('Estado', 'Status'), `<span>${st}</span>`) +
      field(L('Ao abrir a app', 'When the app opens'), check('data-upd', c.updates.auto, L('Instalar versões novas sozinho', 'Install new versions by itself')), L('Só acontece ao abrir, antes de ligar as saídas. Com a app aberta nada se instala sem carregares no botão.', 'This only happens on opening, before any output turns on. While the app is open nothing is installed unless you press the button.')) +
      `<div class="row" style="margin-top:14px"><button class="btn" data-cmd="updateCheck" ${['checking', 'downloading'].includes(u.state) ? 'disabled' : ''}>${L('Procurar agora', 'Check now')}</button>${['available', 'ready'].includes(u.state) ? `<button class="btn main" data-act="updateNow">${L('Instalar agora', 'Install now')}</button>` : ''}</div>`; },
  about: () => `<div class="about"><img src="../../assets/icon.png" alt=""><div><h1>TIMER EVENTS</h1><div class="mu">${L('Versão', 'Version')} ${A.version}</div><p style="margin:10px 0 0">${L('Criado por', 'Created by')} <b>Daniel Nunes</b><br><button class="btn" style="margin-top:8px" data-url="https://github.com/NunesDanielPT">github.com/NunesDanielPT</button></p></div></div>
    <div class="kit"><img src="../../assets/showkit.png" alt=""><div class="sp"><b>${L('Faz parte do ShowKit', 'Part of ShowKit')}</b><br><span class="mu">${L('As aplicações de Daniel Nunes para espetáculos e eventos, num só sítio para instalar e atualizar.', 'Daniel Nunes’s apps for shows and events, in one place to install and update.')}</span></div><button class="btn" data-url="https://github.com/NunesDanielPT/launcher-catalog">ShowKit</button></div>
    <p class="mu" style="max-width:66ch">${L('NDI® é uma marca registada da Vizrt NDI AB. Companion é um projeto da Bitfocus. O TIMER EVENTS não está ligado a nenhuma delas. Tipos de letra Barlow, DSEG, Roboto Mono e Archivo, de licença aberta.', 'NDI® is a registered trademark of Vizrt NDI AB. Companion is a Bitfocus project. TIMER EVENTS is not affiliated with either. Barlow, DSEG, Roboto Mono and Archivo typefaces, under open licences.')}</p>`,
};

function openSettings(p) { page = P[p] ? p : 'general'; recording = null; $('#settings').hidden = false; if (!$('#page')) $('#settings').innerHTML = '<nav id="nav"></nav><div id="page"></div>'; $('#page')._html = null; $('#page')._force = true; drawSettings(); $('#page')._force = false; $('#page').scrollTop = 0; }
function closeSettings() { if (document.activeElement) document.activeElement.blur(); $('#settings').hidden = true; page = null; }
function drawSettings() {
  drawDialog();
  if (!page || !A) return;
  put('#nav', `<h2>${L('Definições', 'Settings')}</h2>` + Object.entries(PAGES()).map(([k, v]) => `<button data-page="${k}" class="${k === page ? 'on' : ''}">${v}</button>`).join('') + `<span class="sp"></span><button data-closeset class="btn main" style="text-align:center;color:#161b20;background:var(--tx)">${L('Voltar aos timers', 'Back to the timers')}</button>`);
  put('#page', '<div>' + P[page](S.cfg) + '</div>', box => { const q = box.querySelector('[data-qr]'); if (q) { const g = qrcode(0, 'M'); g.addData(q.dataset.qr); g.make(); q.innerHTML = g.createSvgTag({ scalable: true, margin: 0 }); } });
}
/* the layout pictures run a made-up 40-minute panel, always at the same moment */
const demo = () => ({ cfg: { lang: S.cfg.lang, look: S.cfg.look, lights: S.cfg.lights, selected: 'd', outputs: [], timers: [{ id: 'd', name: L('Painel', 'Panel'), mode: 'down', dur: 2400, layout: 'digits', subs: [{ id: 'a', name: 'Ana Reis', dur: 900 }, { id: 'b', name: 'Rui Costa', dur: 300 }, { id: 'c', name: 'Eva Lima', dur: 600 }] }] }, rt: { timers: { d: { st: 'pause', acc: 1133000, t0: 0, adj: 0, sub: 1, subAt: 900000, subAdj: {}, used: { a: 900000 } } }, black: {}, flash: {}, msgs: [] } });
function tickSettings(c) { if (page === 'looks') { const D = demo(); for (const e of document.querySelectorAll('[data-demo]')) { if (!e._s) e._s = new Stage(e, { timer: 'd', layout: e.dataset.demo }); e._s.data(D); e._s.draw(0, c.wall); } } }

const cfgSave = data => { for (const k of Object.keys(data)) if (Array.isArray(data[k])) S.cfg[k] = data[k]; return run('config', { data }); };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) { if (e.target.id === 'dialog') closeDialog(); return; } const d = b.dataset, has = k => k in d;
  if (has('closeset')) return closeSettings();
  if (has('close')) return closeDialog();
  if (d.lang) return cfgSave({ lang: d.lang });
  if (d.url) return cmd('openUrl', { url: d.url });
  if (d.copy) return navigator.clipboard.writeText(d.copy).then(() => toast(L('Endereço copiado', 'Address copied')));
  if (d.model) return patchTimer({ layout: d.model });
  if (d.own) return patchTimer({ lights: d.own === '1' ? JSON.parse(JSON.stringify(S.cfg.lights)) : null });
  if (d.over) return patchTimer({ over: d.over });
  if (d.oadd) return run('outputAdd', { type: d.oadd });
  if (d.odel) return run('outputDel', { output: d.odel });
  if (d.predel) return cfgSave({ presets: S.cfg.presets.filter((x, i) => i !== +d.predel) });
  if (has('preadd')) return cfgSave({ presets: [...S.cfg.presets, 600] });
  if (d.mdel) return cfgSave({ messages: S.cfg.messages.filter((x, i) => i !== +d.mdel) });
  if (has('madd')) return cfgSave({ messages: [...S.cfg.messages, { id: 'm' + Date.now().toString(36), text: L('Nova mensagem', 'New message'), pos: 'bar', color: '#ffffff', blink: false, secs: 0 }] });
  if (d.key) { recording = recording === d.key ? null : d.key; return drawSettings(); }
  if (['lunit', 'ldel', 'ladd', 'lreset'].some(has)) {
    const { val, save, dur } = lightsTarget(b);
    if (has('lreset')) return save(JSON.parse(JSON.stringify(Core.DEFAULT_LIGHTS)));
    if (d.ldel) val.stages.splice(+d.ldel, 1);
    if (has('ladd')) { const mid = val.stages.filter((s, i) => i && +s.at > 0), low = mid.length ? Math.min(...mid.map(s => +s.at)) : val.unit === 'sec' ? dur : 100; val.stages.push({ at: Math.max(1, Math.round(low / 2)), color: '#ff8a1f', blink: false }); }
    // keep the same moments when changing between percentage and time
    if (d.lunit && d.lunit !== val.unit) { val.unit = d.lunit; val.stages.forEach((s, i) => { if (i && +s.at > 0) s.at = Math.max(1, Math.round(d.lunit === 'sec' ? s.at * dur / 100 : Math.min(99, s.at / dur * 100))); }); }
    return save(val);
  }
});
document.addEventListener('change', e => {
  const x = e.target, d = x.dataset, has = k => k in d, v = x.type === 'checkbox' ? x.checked : x.value;
  const secsOf = () => { const s = Core.parseTime(x.value); if (!s) { toast(explain('invalid time')); $('#page')._html = null; x.blur(); drawSettings(); return null; } return s; };
  if (has('cfg')) return cfgSave({ [d.cfg]: v });
  if (has('upd')) return cfgSave({ updates: { auto: v } });
  if (has('look')) return cfgSave({ look: { [d.look]: v } });
  if (has('ip')) { ipPick = +v; x.blur(); return drawSettings(); }
  if (has('net')) { if (d.net === 'port' && !(+v >= 1024 && +v <= 65535)) { toast(L('Escolhe uma porta entre 1024 e 65535.', 'Choose a port between 1024 and 65535.')); x.value = S.cfg.net.port; return; } return cfgSave({ net: { [d.net]: d.net === 'port' ? +v : v.trim() } }); }
  if (has('pre')) { const s = secsOf(); if (s) { x.value = T(s); cfgSave({ presets: S.cfg.presets.map((p, i) => (i === +d.pre ? s : p)) }); } return; }
  if (has('step')) { const s = secsOf(); if (s) { x.value = T(s); cfgSave({ steps: S.cfg.steps.map((p, i) => (i === +d.step ? s : p)) }); } return; }
  if (has('mk')) return cfgSave({ messages: S.cfg.messages.map((m, i) => (i === +d.mi ? Object.assign({}, m, { [d.mk]: d.mk === 'secs' ? +v : v }) : m)) });
  if (has('ok')) { run('outputSet', { output: d.o, data: { [d.ok]: d.ok === 'fps' ? +v : v } }); if (x.tagName === 'SELECT') x.blur(); return; }
  if (has('oshow')) return run('outputSet', { output: d.o, data: { show: { [d.oshow]: v } } });
  if (['lcol', 'lat', 'lblink', 'lgrad'].some(has)) {
    const { val, save } = lightsTarget(x);
    if (has('lgrad')) val.gradual = v;
    if (has('lcol')) val.stages[+d.lcol].color = v;
    if (has('lblink')) val.stages[+d.lblink].blink = v;
    if (has('lat')) { const n = val.unit === 'sec' ? Core.parseTime(v) : parseFloat(String(v).replace(',', '.')); if (!(n > 0) || (val.unit === 'pct' && n >= 100)) { toast(L('Valor inválido.', 'Invalid value.')); x.value = val.unit === 'sec' ? T(val.stages[+d.lat].at) : val.stages[+d.lat].at; return; } val.stages[+d.lat].at = n; }
    if (x.type === 'color') x.blur();
    return save(val);
  }
});
document.addEventListener('keydown', e => {
  if (!recording) return; e.preventDefault(); e.stopPropagation();
  const k = keyOf(e); if (!k) return;
  const [w, n] = recording.split(':'), m = Object.assign({}, S.cfg[w]);
  if (k === 'Backspace') m[n] = '';
  else { for (const o of Object.keys(m)) if (m[o] === k) m[o] = ''; m[n] = k; } // one key, one action
  recording = null; cfgSave({ [w]: m });
}, true);
