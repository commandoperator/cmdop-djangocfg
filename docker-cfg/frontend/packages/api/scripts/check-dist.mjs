#!/usr/bin/env node
/**
 * Fails when dist/ holds a file that no package entry reaches.
 *
 * tsup writes into dist/ without removing what an earlier build left there, a
 * turbo cache hit restores outputs over whatever is already in dist/, and the
 * publisher copies dist/ into the stage as it is. @djangocfg/api@2.1.663
 * shipped 72 chunk files (and their 72 maps) that none of its entries load.
 *
 * The walk starts at every target in package.json `exports` (plus `main`,
 * `module`, `types`) and follows, from each file it reaches:
 *   - relative `import`/`export ... from`/`import()`/`require()` specifiers
 *     (JS) and relative imports and `/// <reference path>` (declarations);
 *   - the file's `sourceMappingURL`;
 *   - the declaration TypeScript looks up beside a JS file
 *     (x.mjs -> x.d.mts, x.cjs -> x.d.cts, x.js -> x.d.ts).
 * Any file under dist/ the walk does not reach is reported, as is an export
 * target that does not exist. Either one exits 1.
 *
 * It also holds the layout of the build (scripts/module-tree.ts):
 *   - one copy: esbuild names the source above each piece of output
 *     (`// src/...`), and a source may stand in one file per format. Until
 *     2.1.811 every entry carried the whole generated client, and a page that
 *     used two entries loaded it twice;
 *   - "use client" stands on the client entries, and on no file that a
 *     server-safe entry reaches;
 *   - no `.describe(` in the generated client: a browser has no use for it.
 *
 * Node built-ins only: it also runs as `prepublishOnly` inside the publish
 * stage, which has no node_modules.
 *
 * Usage: node scripts/check-dist.mjs [packageDir]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const distDir = join(pkgDir, 'dist');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const rel = (p) => relative(pkgDir, p).split(sep).join('/');

if (!existsSync(distDir) || !statSync(distDir).isDirectory()) {
  console.error(`check-dist: ${rel(distDir)}/ does not exist; run the build first`);
  process.exit(1);
}

function targets(node, out) {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) for (const n of node) targets(n, out);
  else if (node && typeof node === 'object') for (const n of Object.values(node)) targets(n, out);
  return out;
}

const roots = [
  ...new Set(
    targets(pkg.exports, [pkg.main, pkg.module, pkg.types, pkg.typings].filter(Boolean))
      .map((p) => resolve(pkgDir, p))
      .filter((p) => p.startsWith(distDir + sep)),
  ),
];

const JS = /\.(mjs|cjs|js)$/;
const DTS = /\.d\.(ts|mts|cts)$/;
const JS_SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"\n]+)\1/g;
const REF_PATH = /\/\/\/\s*<reference\s+path\s*=\s*(['"])([^'"\n]+)\1/g;
const SOURCE_MAP = /[#@]\s*sourceMappingURL=([^\s'"*]+)/g;
const SIBLING_DTS = { mjs: 'd.mts', cjs: 'd.cts', js: 'd.ts' };

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const firstFile = (candidates) => candidates.find(isFile);

function resolveJs(from, spec) {
  const base = resolve(dirname(from), spec);
  return firstFile([base, ...['.mjs', '.cjs', '.js'].flatMap((e) => [base + e, join(base, `index${e}`)])]);
}

function resolveDts(from, spec) {
  const base = resolve(dirname(from), spec);
  if (DTS.test(base)) return firstFile([base]);
  const stem = base.replace(/\.(mjs|cjs|js|ts|mts|cts)$/, '');
  const ext = base.match(/\.(mjs|cjs|js)$/)?.[1];
  const preferred = ext ? [`${stem}.${SIBLING_DTS[ext]}`] : [];
  return firstFile([...preferred, `${stem}.d.ts`, `${stem}.d.mts`, `${stem}.d.cts`, join(stem, 'index.d.ts')]);
}

const reached = new Set();
const missingRoots = [];
const dangling = [];
const queue = [...roots];

for (const root of roots) if (!isFile(root)) missingRoots.push(root);

while (queue.length) {
  const file = queue.pop();
  if (reached.has(file) || !isFile(file)) continue;
  reached.add(file);

  const isDts = DTS.test(file);
  if (!isDts && !JS.test(file)) continue;
  const code = readFileSync(file, 'utf8');
  const next = [];

  for (const [, , spec] of code.matchAll(JS_SPEC)) {
    const hit = isDts ? resolveDts(file, spec) : resolveJs(file, spec);
    if (hit) next.push(hit);
    else dangling.push(`${rel(file)} -> ${spec}`);
  }
  if (isDts) {
    for (const [, , spec] of code.matchAll(REF_PATH)) {
      const hit = resolveDts(file, spec);
      if (hit) next.push(hit);
    }
  }
  for (const [, url] of code.matchAll(SOURCE_MAP)) {
    if (!url.startsWith('data:')) next.push(resolve(dirname(file), url));
  }
  if (!isDts) {
    const ext = file.match(JS)[1];
    next.push(file.replace(JS, `.${SIBLING_DTS[ext]}`));
  }
  for (const n of next) if (n.startsWith(distDir + sep) && !reached.has(n)) queue.push(n);
}

/** Entries for client components only; every other one must work in a server component. */
const CLIENT_ENTRIES = ['auth', 'clients', 'hooks'];
const layout = [];
const isClient = (code) => /^\s*(?:(['"])use strict\1;\s*)?(['"])use client\2/.test(code);

const homes = new Map();
for (const file of reached) {
  if (!JS.test(file)) continue;
  const code = readFileSync(file, 'utf8');
  for (const [, source] of code.matchAll(/^\/\/ (src\/\S+)$/gm)) {
    const key = `${source} (${file.match(JS)[1]})`;
    homes.set(key, (homes.get(key) ?? new Set()).add(rel(file)));
  }
  if (/_api\/generated\/models\//.test(rel(file)) && code.includes('.describe(')) layout.push(`${rel(file)} still has .describe(): regenerate the client`);
}
for (const [source, files] of homes) if (files.size > 1) layout.push(`${source} is bundled ${files.size} times: ${[...files].join(', ')}`);

for (const root of roots.filter((file) => JS.test(file) && isFile(file))) {
  const client = CLIENT_ENTRIES.some((name) => rel(root).startsWith(`dist/${name}.`));
  if (client) {
    if (!isClient(readFileSync(root, 'utf8'))) layout.push(`${rel(root)} must start with "use client"`);
    continue;
  }
  const seen = new Set();
  const walk = [root];
  while (walk.length) {
    const file = walk.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    if (isClient(code)) layout.push(`${rel(root)} is server-safe but reaches the client file ${rel(file)}`);
    for (const [, , spec] of code.matchAll(JS_SPEC)) {
      const hit = resolveJs(file, spec);
      if (hit) walk.push(hit);
    }
  }
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const all = listFiles(distDir);
const unreached = all.filter((f) => !reached.has(f)).sort();

for (const d of dangling) console.warn(`check-dist: warning: relative import resolves to no file: ${d}`);

for (const line of layout.slice(0, 20)) console.error(`check-dist: ${line}`);
if (layout.length > 20) console.error(`  ... and ${layout.length - 20} more`);

if (missingRoots.length || unreached.length || layout.length) {
  for (const m of missingRoots) console.error(`check-dist: export target missing: ${rel(m)}`);
  if (unreached.length) {
    const shown = 20;
    console.error(
      `check-dist: ${unreached.length} of ${all.length} files in ${rel(distDir)}/ are reached by no entry ` +
        '(stale output of an earlier build?). Rebuild from an empty dist/: `pnpm build`.',
    );
    for (const f of unreached.slice(0, shown)) console.error(`  ${rel(f)}`);
    if (unreached.length > shown) console.error(`  ... and ${unreached.length - shown} more`);
  }
  process.exit(1);
}

console.log(`check-dist: ${all.length} files in ${rel(distDir)}/, all reached from ${roots.length} export targets`);
