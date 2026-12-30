#!/usr/bin/env node
/**
 * What a public page takes from our packages: `BaseApp` and a legal page, minified and gzipped.
 *
 *   node scripts/page-weight.mjs            totals and the largest contributors
 *   node scripts/page-weight.mjs --all      every contributor
 *   node scripts/page-weight.mjs --why zod  the shortest chain of imports to a file whose path holds the word
 *   node scripts/page-weight.mjs --check    fails above the budgets below (a test of `layouts` runs it)
 *
 * esbuild over the sources and the built `dist/` of api, i18n: a few seconds, build those two first. React and Next are
 * left out, a project has them anyway. Next's own bundler (Turbopack) drops a little less than esbuild: use this to
 * compare, and a build of `apps/demo` for the number a visitor pays.
 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fromApi = createRequire(join(root, 'packages/api/package.json'));
const esbuild = createRequire(fromApi.resolve('tsup'))('esbuild');

/** KB gzip. Lower them when a change makes the page lighter; raise one only with the reason in the commit. */
const BUDGET = { total: 175, '@djangocfg/api': 29 };

const args = process.argv.slice(2);
const kb = (bytes) => (bytes / 1024).toFixed(1).padStart(7);

for (const built of ['packages/api/dist/index.mjs', 'packages/i18n/dist/index.mjs']) {
  if (!existsSync(join(root, built))) {
    console.error(`page-weight: ${built} is missing; run \`pnpm turbo build --filter=@djangocfg/api --filter=@djangocfg/i18n\``);
    process.exit(1);
  }
}

const PAGE = `
import { createElement } from 'react';
import { BaseApp } from '@djangocfg/layouts';
import { PrivacyPage } from '@djangocfg/layouts/pages';
export const Page = () => createElement(BaseApp, null, createElement(PrivacyPage));
`;

const result = await esbuild.build({
  stdin: { contents: PAGE, resolveDir: join(root, 'apps/demo'), loader: 'tsx' },
  bundle: true,
  format: 'esm',
  minify: true,
  metafile: true,
  write: false,
  outfile: '/page.js',
  absWorkingDir: root,
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  conditions: ['production', 'module'],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  external: ['react', 'react-dom', 'react/*', 'react-dom/*', 'next', 'next/*', 'node:*'],
  loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
  logLevel: 'error',
  plugins: [
    {
      // What `import()` brings is not in the first load. Left in, esbuild would also count all of a file that
      // somebody loads later (each of lucide's 1,900 icons) as used now.
      name: 'later',
      setup: ({ onResolve }) => onResolve({ filter: /./ }, ({ kind }) => (kind === 'dynamic-import' ? { path: 'later', external: true } : null)),
    },
  ],
});

const { inputs, outputs } = result.metafile;
const [output] = Object.values(outputs);
const total = gzipSync(result.outputFiles[0].contents).length;

function ownerOf(input) {
  const inStore = input.lastIndexOf('node_modules/');
  if (inStore >= 0) {
    const parts = input.slice(inStore + 'node_modules/'.length).split('/');
    return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
  }
  return input.match(/^packages\/([^/]+)/) ? `@djangocfg/${input.split('/')[1]}` : input;
}

const sum = (map, key, bytes) => map.set(key, (map.get(key) ?? 0) + bytes);
const owners = new Map();
const files = new Map();
// gzip knows no packages: each file gets its share by its minified bytes.
const rate = total / output.bytes;
for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
  if (!bytesInOutput) continue;
  sum(owners, ownerOf(input), bytesInOutput * rate);
  sum(files, input, bytesInOutput * rate);
}

if (args.includes('--why')) {
  const word = args[args.indexOf('--why') + 1];
  const from = new Map([['<stdin>', null]]);
  const queue = ['<stdin>'];
  while (queue.length) {
    const at = queue.shift();
    if (at.includes(word) && files.has(at)) {
      const chain = [];
      for (let file = at; file; file = from.get(file)) chain.unshift(file);
      console.log(chain.join('\n  -> '));
      process.exit(0);
    }
    for (const link of inputs[at]?.imports ?? []) {
      if (link.external || from.has(link.path)) continue;
      from.set(link.path, at);
      queue.push(link.path);
    }
  }
  console.log(`page-weight: nothing in the first load has "${word}" in its path`);
  process.exit(0);
}

if (args.includes('--check')) {
  const weights = { total, ...Object.fromEntries(owners) };
  const over = Object.entries(BUDGET).filter(([name, limit]) => weights[name] / 1024 > limit);
  for (const [name, limit] of Object.entries(BUDGET)) console.log(`${kb(weights[name] ?? 0)} KB of ${limit}  ${name}`);
  // Not a budget: once it is here it is all here. A schema is loaded with `import()`, a type with `import type`.
  if (owners.has('zod')) {
    console.error('\npage-weight: zod is back on every page. `node scripts/page-weight.mjs --why zod` says who asks for it.');
    process.exit(1);
  }
  if (over.length) {
    console.error('\npage-weight: over the budget. `node scripts/page-weight.mjs` lists what a page takes, `--why <word>` who asks for it.\nIs packages/api/dist fresh? It is measured as it is built.');
    process.exit(1);
  }
  process.exit(0);
}

const top = (map, count) => [...map].sort((a, b) => b[1] - a[1]).slice(0, args.includes('--all') ? undefined : count);
console.log(`First load, without React and Next: ${kb(total)} KB gzip, ${kb(output.bytes)} KB minified\n`);
console.log('By package, KB gzip');
for (const [name, bytes] of top(owners, 20)) console.log(`${kb(bytes)}  ${name}`);
console.log('\nBy file, KB gzip');
for (const [name, bytes] of top(files, 25)) console.log(`${kb(bytes)}  ${name.replace(/^.*node_modules\//, '')}`);
