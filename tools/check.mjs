#!/usr/bin/env node
/**
 * Pre-push sanity check (npm run check):
 *  - every JS file parses
 *  - every local file referenced from HTML exists
 *  - the service worker app-shell list points at real files
 *  - no secret (service_role) key was committed by mistake
 */
import { readdir, readFile, access } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const SKIP = new Set(['.git', 'node_modules', '.vscode', '.github', '_site']);
let errors = 0;
const fail = (m) => { errors++; console.error('  ✗ ' + m); };

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p))); else out.push(p);
  }
  return out;
}
const exists = (p) => access(p).then(() => true, () => false);

const files = await walk(ROOT);
for (const f of files.filter((f) => ['.js', '.mjs'].includes(extname(f)))) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { fail(`${f.slice(ROOT.length + 1)}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}
for (const f of files.filter((f) => extname(f) === '.html')) {
  const html = await readFile(f, 'utf8');
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"#:]+?)"/g)) {
    if (!(await exists(join(dirname(f), ref)))) fail(`${f.slice(ROOT.length + 1)} → missing ${ref}`);
  }
}
const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
for (const [, ref] of sw.matchAll(/'\.\/([^']*)'/g)) {
  if (ref && !(await exists(join(ROOT, ref)))) fail(`sw.js SHELL → missing ${ref}`);
}
for (const f of files.filter((f) => ['.js', '.html', '.json', '.md'].includes(extname(f)))) {
  const t = await readFile(f, 'utf8');
  if (/sb_secret_|service_role"?\s*[:=]\s*"?eyJ/.test(t)) fail(`${f.slice(ROOT.length + 1)} looks like it contains a SECRET key — remove it!`);
}
console.log(errors ? `\n${errors} problem(s) found.` : '✓ All checks passed.');
process.exit(errors ? 1 : 0);
