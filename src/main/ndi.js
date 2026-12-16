'use strict';
/*
 * NDI video sender, through the NDI runtime already installed on the computer (NDI Tools).
 * The DLL is not shipped with the app: it is loaded at run time from NDI_RUNTIME_DIR_V6 / V5 / V4.
 * Frames are handed over on a worker thread, so a slow network can never hold up the timers.
 */
const path = require('path');
const fs = require('fs');

const BGRA = 0x41524742, PROGRESSIVE = 1, SYNTH = 9223372036854775807n;
let koffi = null, api = null;

function findRuntime() {
  if (process.env.TIMEREVENTS_NDI_LIB) return process.env.TIMEREVENTS_NDI_LIB;
  if (process.platform !== 'win32') return null;
  const dirs = ['NDI_RUNTIME_DIR_V6', 'NDI_RUNTIME_DIR_V5', 'NDI_RUNTIME_DIR_V4'].map(v => process.env[v]).filter(Boolean);
  dirs.push('C:\\Program Files\\NDI\\NDI 6 Runtime\\v6', 'C:\\Program Files\\NDI\\NDI 6 Tools\\Runtime', 'C:\\Program Files\\NDI\\NDI 5 Runtime\\v5');
  return dirs.map(d => path.join(d, 'Processing.NDI.Lib.x64.dll')).find(f => fs.existsSync(f)) || null;
}
function load() {
  if (api) return api;
  const lib = findRuntime();
  if (!lib) { const e = new Error('NDI runtime not found'); e.code = 'NO_NDI'; throw e; }
  koffi = koffi || require('koffi');
  const h = koffi.load(lib);
  if (!load.types) {
    koffi.struct('NDIlib_send_create_t', { p_ndi_name: 'const char *', p_groups: 'const char *', clock_video: 'bool', clock_audio: 'bool' });
    koffi.struct('NDIlib_video_frame_v2_t', {
      xres: 'int', yres: 'int', FourCC: 'int', frame_rate_N: 'int', frame_rate_D: 'int', picture_aspect_ratio: 'float',
      frame_format_type: 'int', timecode: 'int64_t', p_data: 'uint8_t *', line_stride_in_bytes: 'int', p_metadata: 'const char *', timestamp: 'int64_t',
    });
    load.types = true;
  }
  const a = {
    initialize: h.func('bool NDIlib_initialize()'),
    create: h.func('void *NDIlib_send_create(const NDIlib_send_create_t *p)'),
    destroy: h.func('void NDIlib_send_destroy(void *p)'),
    video: h.func('void NDIlib_send_send_video_v2(void *p, const NDIlib_video_frame_v2_t *f)'),
    viewers: h.func('int NDIlib_send_get_no_connections(void *p, uint32_t timeout)'),
  };
  if (!a.initialize()) throw new Error('NDI could not start (NDIlib_initialize)');
  return (api = a);
}

/** Chromium gives premultiplied alpha; NDI wants it straight. Opaque and empty pixels are left alone. */
function straighten(buf) {
  const px = new Uint32Array(buf.buffer, buf.byteOffset, buf.length >> 2);
  for (let i = 0; i < px.length; i++) {
    const v = px[i], a = v >>> 24;
    if (a === 255 || a === 0) continue;
    const k = 255 / a;
    px[i] = (a << 24 | Math.min(255, (v >> 16 & 255) * k + .5) << 16 | Math.min(255, (v >> 8 & 255) * k + .5) << 8 | Math.min(255, (v & 255) * k + .5)) >>> 0;
  }
  return buf;
}

class NdiSender {
  constructor(name) {
    const a = load();
    this.h = a.create({ p_ndi_name: name, p_groups: null, clock_video: false, clock_audio: false });
    if (!this.h) throw new Error('NDI source "' + name + '" could not be created');
    this.busy = false; this.sent = 0; this.dead = false;
  }
  /** Returns false when the previous frame is still going out (this one is skipped). */
  send(buf, w, h, fps) {
    if (this.busy || this.dead || buf.length < w * h * 4) return false;
    this.busy = true; this.held = buf; // keep the buffer alive until the worker thread is done with it
    api.video.async(this.h, {
      xres: w, yres: h, FourCC: BGRA, frame_rate_N: fps * 1000, frame_rate_D: 1000, picture_aspect_ratio: w / h,
      frame_format_type: PROGRESSIVE, timecode: SYNTH, p_data: buf, line_stride_in_bytes: w * 4, p_metadata: null, timestamp: 0n,
    }, () => { this.busy = false; this.held = null; this.sent++; if (this.dead) this._free(); });
    return true;
  }
  viewers() { return this.dead ? 0 : api.viewers(this.h, 0); }
  _free() { if (this.h) { api.destroy(this.h); this.h = null; } }
  stop() { if (this.dead) return; this.dead = true; if (!this.busy) this._free(); }
}
module.exports = { NdiSender, findRuntime, straighten };
