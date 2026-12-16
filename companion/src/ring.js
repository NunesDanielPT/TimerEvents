/** Draws the time-left ring of a timer button: RGBA, w x h, smooth edges. */
export function ring(w, h, frac, color, bg) {
  const buf = Buffer.alloc(w * h * 4), cx = (w - 1) / 2, cy = (h - 1) / 2, R = Math.min(w, h) / 2 - 1.5, T = Math.max(3, R * 0.15);
  const rgb = c => [c >> 16 & 255, c >> 8 & 255, c & 255];
  const A = rgb(color), B = rgb(bg), lim = frac * 2 * Math.PI;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    const a = Math.min(1, Math.max(0, R - d + 0.5)) * Math.min(1, Math.max(0, d - (R - T) + 0.5));
    if (!a) continue;
    let an = Math.atan2(dx, -dy); if (an < 0) an += 2 * Math.PI;
    const c = frac > 0 && an <= lim ? A : B, i = (y * w + x) * 4;
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = Math.round(a * 255);
  }
  return buf;
}
/** Time-left bar along the bottom of a button: RGBA, w x h. */
export function bar(w, h, frac, color, bg) {
  const buf = Buffer.alloc(w * h * 4), T = Math.round(h * 0.14), to = Math.round(w * frac);
  for (let y = h - T; y < h; y++) for (let x = 0; x < w; x++) { const c = x < to ? color : bg, i = (y * w + x) * 4; buf[i] = c >> 16 & 255; buf[i + 1] = c >> 8 & 255; buf[i + 2] = c & 255; buf[i + 3] = 255; }
  return buf;
}
