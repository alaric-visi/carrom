// Fails if the production JavaScript, gzipped, grows past its budgets.
// Run after `npm run build`.
//
// The shell (React, the game rules and the page around the board) must stay
// small so the page appears quickly on a phone; the 3D scene (three.js and
// React Three Fiber) loads after it. Until Phase 4 everything was one 322 KB
// file.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Budgets in KB, gzipped. */
const SHELL_BUDGET_KB = 100;
const LAZY_CHUNK_BUDGET_KB = 350;
const DIST = 'dist';
const ASSETS_DIR = join(DIST, 'assets');

if (!existsSync(ASSETS_DIR)) {
  console.error(`No ${ASSETS_DIR} folder. Run \`npm run build\` first.`);
  process.exit(1);
}

// The shell is the module script the page itself loads.
const html = await readFile(join(DIST, 'index.html'), 'utf8');
const shell = /<script type="module"[^>]*src="\.\/assets\/([^"]+\.js)"/.exec(html)?.[1];
if (!shell) {
  console.error('Could not find the entry script in dist/index.html.');
  process.exit(1);
}

const kb = async (file) => gzipSync(await readFile(join(ASSETS_DIR, file))).length / 1024;
const scripts = (await readdir(ASSETS_DIR)).filter((file) => file.endsWith('.js'));

let failed = false;
let total = 0;
for (const file of scripts) {
  const size = await kb(file);
  total += size;
  const budget = file === shell ? SHELL_BUDGET_KB : LAZY_CHUNK_BUDGET_KB;
  const over = size > budget;
  failed ||= over;
  const role = file === shell ? 'shell' : 'lazy';
  console.log(
    `${file}  ${size.toFixed(1)} KB gzipped (${role}, budget ${budget} KB)${over ? '  OVER BUDGET' : ''}`,
  );
}
console.log(`Total: ${total.toFixed(1)} KB gzipped`);
if (failed) process.exit(1);
