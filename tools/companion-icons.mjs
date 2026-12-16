// Draws the pictures of the Companion buttons (needs rsvg-convert). Run after changing src/shared/icons.js.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { I } = createRequire(import.meta.url)('../src/shared/icons.js');
const GO = '#2fd071', WAIT = '#ffc22e', STOP = '#ff6a5e', TX = '#f1f4f6', INK = '#161b20';
const set = {
  play: ['play', GO], pause: ['pause', INK], reset: ['reset', TX], next: ['next', TX], prev: ['prev', TX], plus: ['plus', GO], minus: ['minus', STOP], fit: ['fit', TX],
  clock: ['clock', WAIT], message: ['message', TX, 22], message_on: ['message', INK, 22], messageoff: ['messageoff', STOP], black: ['black', TX], black_on: ['black', INK], flash: ['flash', WAIT],
  hdmi: ['hdmi', TX], hdmi_on: ['hdmi', INK], ndi: ['ndi', TX], ndi_on: ['ndi', INK], web: ['web', TX], web_on: ['web', INK], light: ['light', GO],
};
const out = {};
for (const [k, [n, c, z = 36]] of Object.entries(set)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" color="${c}"><svg x="${36 - z / 2}" y="5" width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round">${I[n].replaceAll('currentColor', c)}</svg></svg>`;
  out[k] = execFileSync('rsvg-convert', ['-w', '144', '-h', '144'], { input: svg }).toString('base64');
}
const svg = fs.readFileSync(new URL('../assets/icon.svg', import.meta.url), 'utf8');
out.logo = execFileSync('rsvg-convert', ['-w', '144', '-h', '144'], { input: svg }).toString('base64');
fs.writeFileSync(new URL('../companion/src/icons.json', import.meta.url), JSON.stringify(out, null, 1));
