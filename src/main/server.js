'use strict';
/*
 * Network side: output pages (/out/1), phone remote (/remote), HTTP API (/api/...) and the WebSocket (/ws)
 * used by the pages and by the Companion module. Looking needs no PIN; controlling does, if one is set.
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const Core = require('../shared/core.js');
const { REMOTE } = require('./engine.js');

const SRC = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };

function addresses() {
  const out = [];
  for (const [name, L] of Object.entries(os.networkInterfaces())) for (const a of L || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, ip: a.address });
  return out;
}

class Server {
  constructor(engine, onStatus, version) {
    this.engine = engine; this.onStatus = onStatus; this.version = version;
    this.status = { on: false, port: 0, error: '' }; this.peers = new Set(); this.closed = false;
    engine.on('change', () => this.broadcast());
  }
  get counts() { const c = { companion: 0, output: 0, remote: 0 }; for (const p of this.peers) if (p.role in c) c[p.role]++; return c; }
  start() {
    clearTimeout(this.retry);
    const port = +this.engine.cfg.net.port || 8140;
    const srv = this.srv = http.createServer((q, r) => this._http(q, r).catch(() => { r.statusCode = 500; r.end(); }));
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
    srv.on('upgrade', (q, sock, head) => {
      let host = null; try { host = q.headers.origin ? new URL(q.headers.origin).host : null; } catch (e) { host = '-'; }
      // a web page from somewhere else must not be able to drive the timers through this browser
      if (q.url.split('?')[0] !== '/ws' || (host && host !== q.headers.host)) { sock.destroy(); return; }
      this.wss.handleUpgrade(q, sock, head, ws => this._peer(ws));
    });
    srv.on('error', e => {
      this._status({ on: false, port, error: e.code || e.message });
      if (!this.closed) this.retry = setTimeout(() => this.start(), 5000);
    });
    srv.listen(port, () => this._status({ on: true, port, error: '' }));
    this.beat = this.beat || setInterval(() => { for (const p of this.peers) { if (!p.alive) { p.ws.terminate(); continue; } p.alive = false; p.ws.ping(); } }, 10000);
  }
  _status(s) { this.status = s; this.onStatus(); }
  restart() { this._stop(() => this.start()); }
  _stop(done) {
    clearTimeout(this.retry);
    for (const p of this.peers) p.ws.terminate();
    this.peers.clear();
    if (this.srv && this.srv.listening) { this.srv.close(() => done && done()); this.srv.closeAllConnections(); } else if (done) done();
  }
  stop() { this.closed = true; clearInterval(this.beat); this._stop(); }

  _allowed(pin) { const want = String(this.engine.cfg.net.pin || ''); return !want || String(pin || '') === want; }
  _run(cmd, args) { return REMOTE.has(cmd) ? this.engine.run(cmd, args) : { ok: false, error: 'unknown command: ' + cmd }; }
  broadcast() {
    if (!this.peers.size) return;
    const m = JSON.stringify({ state: this.engine.publicSnapshot() });
    for (const p of this.peers) if (p.ws.readyState === 1 && p.ws.bufferedAmount < 1e6) p.ws.send(m);
  }
  _peer(ws) {
    const p = { ws, role: 'web', ok: this._allowed(''), alive: true };
    this.peers.add(p);
    ws.on('pong', () => { p.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { this.peers.delete(p); this.onStatus(); });
    ws.on('message', d => {
      let m; try { m = JSON.parse(d); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      const say = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
      if (m.ping) return say({ pong: m.ping, now: this.engine.mono() });
      if (m.hello) {
        p.role = String(m.hello); const right = this._allowed(m.pin);
        const reply = () => { p.ok = right; say({ auth: right, version: this.version }); };
        right ? reply() : setTimeout(reply, 400); // slows down guessing
        return this.onStatus();
      }
      if (m.cmd) say({ id: m.id, res: p.ok ? this._run(String(m.cmd), m.args) : { ok: false, error: 'PIN' } });
    });
    ws.send(JSON.stringify({ state: this.engine.publicSnapshot() }));
  }
  /** A new PIN applies at once: everybody has to sign in again. */
  repin() { for (const p of this.peers) p.ws.terminate(); }

  async _http(q, r) {
    const u = new URL(q.url, 'http://x'), p = u.pathname;
    const json = (o, code) => { r.writeHead(code || 200, { 'Content-Type': MIME['.js'].replace('text/javascript', 'application/json'), 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); };
    if (p === '/api/state') {
      const e = this.engine, s = e.snapshot();
      return json({
        app: 'TIMER EVENTS', version: this.version, clock: Core.clock(s.wall), selected: s.cfg.selected,
        timers: s.cfg.timers.map((t, i) => { const v = e.view(t.id); return { n: i + 1, id: t.id, name: t.name, state: v.st, time: v.text, seconds: Math.round(v.left / 1000), over: v.over, color: v.color, total: v.main && v.main.text, sub: v.sub && { n: v.sub.index + 1, name: v.sub.name, time: v.sub.text }, next: v.next ? v.next.name : null }; }),
        outputs: s.cfg.outputs.map((o, i) => ({ n: i + 1, id: o.id, name: o.name, type: o.type, on: !!o.on, timer: o.source, layout: o.layout, black: !!s.rt.black[o.id] })),
        messages: s.rt.msgs.map(m => ({ text: m.text, target: m.target })),
      });
    }
    const api = /^\/api\/(\w+)$/.exec(p);
    if (api) {
      if (['cross-site', 'same-site'].includes(q.headers['sec-fetch-site'])) return json({ ok: false, error: 'forbidden' }, 403);
      let a = Object.fromEntries(u.searchParams);
      if (q.method === 'POST') {
        let b = ''; for await (const c of q) { b += c; if (b.length > 65536) return json({ ok: false, error: 'too large' }, 413); }
        try { a = Object.assign(a, b ? JSON.parse(b) : {}); } catch (e) { return json({ ok: false, error: 'invalid JSON' }, 400); }
      }
      const pin = a.pin || q.headers['x-pin']; delete a.pin;
      if (!this._allowed(pin)) { await new Promise(x => setTimeout(x, 400)); return json({ ok: false, error: 'PIN' }, 401); }
      const res = this._run(api[1], a);
      return json(res, res.ok ? 200 : 400);
    }
    let f = null;
    if (p === '/' || p === '/remote') f = 'web/remote.html';
    else if (/^\/out\/[^/]+$/.test(p)) f = 'web/output.html';
    else if (p === '/icon.png') f = '../assets/icon.png';
    else if (/^\/shared\/(fonts\/)?[\w-]+\.(js|css|woff2)$/.test(p)) f = p.slice(1);
    if (!f) { r.statusCode = 404; return r.end('404'); }
    let data; try { data = await fs.promises.readFile(path.join(SRC, f)); } catch (e) { r.statusCode = 404; return r.end('404'); }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)], 'Cache-Control': f.endsWith('.woff2') ? 'max-age=86400' : 'no-cache' });
    r.end(data);
  }
}
module.exports = { Server, addresses };
