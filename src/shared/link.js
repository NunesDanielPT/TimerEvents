/*
 * Connects a page to the engine. Inside the app it uses the preload bridge; on the network, a WebSocket
 * that reconnects by itself. `clock()` gives the engine's time, whatever this device's own clock says.
 */
(function (root) {
  'use strict';
  function Link(opts) {
    opts = opts || {};
    const L = { snap: null, online: false, onstate: () => {}, onstatus: () => {}, onauth: () => {} };
    let off = null, wallOff = 0, best = Infinity;
    const take = (s, lag) => {
      const p = performance.now();
      // keep the estimate from the quickest reply; move straight away if it is clearly wrong
      const o = s.now + lag - p;
      if (off === null || lag <= best || Math.abs(o - off) > 250) { off = o; best = lag; }
      wallOff = s.wall - s.now; L.snap = s; L.onstate(s);
    };
    L.clock = () => { const now = performance.now() + (off || 0); return { now, wall: now + wallOff }; };
    if (root.api && root.api.state) {
      root.api.on('state', s => { best = Infinity; take(s, 0); });
      root.api.state().then(s => { L.online = true; take(s, 0); L.onstatus(true); });
      L.run = (name, args) => root.api.run(name, args);
      return L;
    }
    let ws, ping, n = 0, pin = opts.pin || ''; const wait = {};
    const open = () => {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      ws.onopen = () => { L.online = true; best = Infinity; send({ hello: opts.role || 'web', out: opts.out, pin }); L.onstatus(true); beat(); ping = setInterval(beat, 5000); };
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.state) { if (off === null) take(m.state, 0); else { L.snap = m.state; wallOff = m.state.wall - m.state.now; L.onstate(m.state); } }
        if (m.pong) { const lag = (performance.now() - m.pong) / 2; const o = m.now + lag - performance.now(); if (lag <= best || Math.abs(o - off) > 250) { off = o; best = lag; } else best += 1; }
        if (m.auth !== undefined) L.onauth(m.auth);
        if (m.id && wait[m.id]) { wait[m.id](m.res); delete wait[m.id]; }
      };
      ws.onclose = () => { clearInterval(ping); if (L.online) { L.online = false; L.onstatus(false); } setTimeout(open, 1000); };
    };
    const send = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const beat = () => send({ ping: performance.now() });
    L.login = p => { pin = p; send({ hello: opts.role || 'web', pin }); };
    L.run = (cmd, args) => new Promise(r => { if (!L.online) return r({ ok: false, error: 'offline' }); const id = ++n; wait[id] = r; send({ id, cmd, args }); });
    open();
    return L;
  }
  root.Link = Link;
})(window);
