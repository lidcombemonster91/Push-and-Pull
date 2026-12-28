// Runs every browser test, four at a time (each file has its own port). Output of a failed file is printed in full.
// New tests/*.mjs files are picked up by themselves. `node tests/all.mjs home sets` runs only those.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url)), SKIP = ['all', 'serve', 'make-icons'], FIRST = ['home', 'e2e', 'robustness', 'flows']; // helpers; longest first
const all = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs')).map((f) => f.slice(0, -4)).filter((f) => !SKIP.includes(f));
const want = process.argv.slice(2), bad = want.filter((f) => !all.includes(f)); if (bad.length) { console.error('no such test: ' + bad.join(', ')); process.exit(1); }
const ports = new Map(); // two files on one port fail at random when they meet: say so at once
for (const f of all) for (const m of new Set([...fs.readFileSync(path.join(dir, f + '.mjs'), 'utf8').matchAll(/(?:serve|listen)\((\d{4})/g)].map((m) => m[1]))) { if (ports.has(m)) { console.error(`port ${m} is used by both ${ports.get(m)} and ${f}`); process.exit(1); } ports.set(m, f); }
const LIMIT = 5 * 60000;
const queue = (want.length ? want : all).sort((a, b) => (FIRST.indexOf(a) + 1 || 99) - (FIRST.indexOf(b) + 1 || 99)), failed = [], total = queue.length;
const run = (f) => new Promise((done) => {
  const t = Date.now(), c = spawn(process.execPath, [path.join(dir, f + '.mjs')]); let out = '';
  const limit = setTimeout(() => { out += `\nstopped: no end after ${LIMIT / 60000} minutes\n`; c.kill('SIGKILL'); }, LIMIT); // a hung test must name itself (S33-CR-06)
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => { clearTimeout(limit); const n = (out.match(/✓/g) || []).length; console.log(`${code === 0 ? '✓' : '✗'} ${f} (${n} checks, ${Math.round((Date.now() - t) / 1000)}s)`); if (code !== 0) { failed.push(f); console.log(out); } done(); });
});
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await run(queue.shift()); }));
console.log(failed.length ? `FAILED: ${failed.join(', ')}` : `all ${total} browser test files passed`); process.exit(failed.length ? 1 : 0);
