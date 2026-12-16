// The module works out the times with the same code as the app.
import fs from 'node:fs';
fs.copyFileSync(new URL('../src/shared/core.js', import.meta.url), new URL('./src/core.cjs', import.meta.url));
