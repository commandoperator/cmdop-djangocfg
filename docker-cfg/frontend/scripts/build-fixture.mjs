#!/usr/bin/env node
/**
 * Build a real consumer app against the packages exactly as npm would ship them.
 *
 *   node scripts/build-fixture.mjs [--no-build] [--work DIR] [--result FILE] [--commit SHA]
 *                                  [--pnpm "CMD ARGS"] [--store-dir DIR] [--keep]
 *
 * 1. coverage: every published package is imported by apps/build-fixture (a `./styles` entry by its globals.css);
 *    a new package or widget the fixture does not use refuses the run, so the fixture cannot fall behind.
 * 2. pack: `scripts/publish/cli.mjs pack --out <work>/tarballs` (the publisher's own staging; `--no-build` packs the
 *    dist/ already built, as on Stage 2).
 * 3. install: a copy of apps/build-fixture in <work>/app, every @djangocfg/* pointed at its tarball (dependency and
 *    pnpm override, so transitive ones such as widget-visual -> widget-video resolve too); `pnpm install` outside the
 *    workspace. Third-party dependencies come from the registry, like any consumer's.
 * 4. `next build` with the fixture's next.config (createBaseNextConfig, default transpile list), with an API origin
 *    set at build time like a consumer image; then the origin must be in the client bundle. Without an origin the
 *    build itself must fail (createBaseNextConfig refuses to ship a bundle whose API requests are all refused).
 * 5. the prerendered app/opengraph-image must be a JPEG: widget-ogimage's native dependency (sharp) loads in a built app.
 * 6. the prerendered page holds the flag of its language and a link to the other one (`LocaleSwitcher`).
 * 7. an ordinary visitor's page (`app/visitor`: a text, and an assistant nobody has opened) loads no more than FIRST_LOAD_KB of
 *    script, and nothing of what it does not use (APART).
 *
 * Why tarballs: in the workspace every @djangocfg package is a symlink to source outside node_modules, which Next
 * compiles anyway. A package missing from DEFAULT_TRANSPILE_PACKAGES therefore builds in the monorepo and fails
 * ("Unknown module type") in every consumer. That shipped in widget-visual 0.2.2 (2026-12-17).
 *
 * Writes a JSON result ({green, step, commit, packages, version, error, seconds, at}) to --result; exit 0 green.
 * The release gate reads it from Stage 2 as `state.build` (devops/stage2/README.md, "Consumer build").
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

import config from '../publish.config.mjs';
import { loadWorkspace } from './publish/lib/workspace.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'apps', 'build-fixture');
/** Published packages with no JavaScript or CSS entry: config a consumer references outside the app (eslint). */
const CONFIG_ONLY = new Set(['@djangocfg/eslint-config']);
const TAIL_LINES = 60;

function parseArgs(argv) {
  const opts = { build: true, work: join(tmpdir(), 'djangocfg-build-fixture'), result: '', commit: '', pnpm: 'pnpm', storeDir: '', keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    switch (a) {
      case '--no-build': opts.build = false; break;
      case '--work': opts.work = resolve(next()); break;
      case '--result': opts.result = resolve(next()); break;
      case '--commit': opts.commit = next(); break;
      case '--pnpm': opts.pnpm = next(); break;
      case '--store-dir': opts.storeDir = next(); break;
      case '--keep': opts.keep = true; break;
      default: throw new Error(`Unknown option "${a}"`);
    }
  }
  return opts;
}

function fixtureSources(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.next'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...fixtureSources(path));
    else if (/\.(tsx?|mjs|css|json)$/.test(entry.name) && entry.name !== 'package.json') out.push(path);
  }
  return out;
}

/** What the fixture does not cover: published packages it never imports, `./styles` entries its CSS never imports. */
export function coverageGaps(members, sources) {
  const all = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
  const css = sources.filter((f) => f.endsWith('.css')).map((f) => readFileSync(f, 'utf8')).join('\n');
  const gaps = [];
  for (const m of members) {
    if (CONFIG_ONLY.has(m.name)) continue;
    const name = m.name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    if (!new RegExp(`['"]${name}['"/]`).test(all)) gaps.push(`${m.name} is not imported`);
    if (m.pkg.exports && m.pkg.exports['./styles'] && !new RegExp(`"${name}/styles[/"]`).test(css)) {
      gaps.push(`${m.name}/styles is not imported by the fixture's CSS`);
    }
  }
  return gaps;
}

/** Run a command, echo and keep its output; resolve with {code, out}. */
function run(cmd, args, { cwd, env } = {}) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (chunk) => { out += chunk; process.stdout.write(chunk); };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', (err) => done({ code: 127, out: `${out}\n${err.message}` }));
    child.on('close', (code) => done({ code: code ?? 1, out }));
  });
}

const tail = (text) => text.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').slice(-TAIL_LINES).join('\n');

function gitCommit() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const result = { green: false, step: 'coverage', commit: opts.commit || gitCommit(), packages: 0, version: '', error: '' };
  const finish = (code) => {
    Object.assign(result, { seconds: Math.round((performance.now() - started) / 1000), at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
    if (opts.result) { mkdirSync(dirname(opts.result), { recursive: true }); writeFileSync(opts.result, `${JSON.stringify(result, null, 2)}\n`); }
    if (!opts.keep) rmSync(opts.work, { recursive: true, force: true });
    console.log(result.green
      ? `✓ build fixture green: ${result.packages} packages ${result.version}, ${result.seconds} s`
      : `✗ build fixture red at ${result.step}: ${result.error.split('\n').filter(Boolean).slice(-3).join(' | ')}`);
    process.exit(code);
  };
  const fail = (step, error) => { Object.assign(result, { step, error: tail(error) }); finish(1); };

  const ws = loadWorkspace(ROOT, config);
  const gaps = coverageGaps(ws.members, fixtureSources(FIXTURE));
  if (gaps.length) return fail('coverage', `apps/build-fixture does not cover every published package:\n${gaps.join('\n')}`);

  rmSync(opts.work, { recursive: true, force: true });
  const tarballs = join(opts.work, 'tarballs');
  const app = join(opts.work, 'app');
  mkdirSync(tarballs, { recursive: true });

  result.step = 'pack';
  const pack = await run(process.execPath, ['scripts/publish/cli.mjs', 'pack', '--out', tarballs, ...(opts.build ? [] : ['--no-build'])], { cwd: ROOT });
  if (pack.code !== 0) return fail('pack', pack.out);
  const manifest = JSON.parse(readFileSync(join(tarballs, 'manifest.json'), 'utf8'));
  Object.assign(result, { packages: Object.keys(manifest.packages).length, version: manifest.version });

  result.step = 'install';
  cpSync(FIXTURE, app, { recursive: true, filter: (src) => !/[/\\](node_modules|\.next)$/.test(src) });
  const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
  const local = Object.fromEntries(Object.entries(manifest.packages).map(([name, file]) => [name, `file:${relative(app, file)}`]));
  pkg.dependencies = { ...pkg.dependencies, ...local };
  pkg.pnpm = { ...pkg.pnpm, overrides: { ...pkg.pnpm?.overrides, ...local } };
  writeFileSync(join(app, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  const [pnpm, ...pnpmArgs] = opts.pnpm.split(' ').filter(Boolean);
  const install = await run(pnpm, [...pnpmArgs, 'install', '--ignore-workspace', '--no-frozen-lockfile', '--reporter=append-only',
    ...(opts.storeDir ? ['--store-dir', opts.storeDir] : [])], { cwd: app, env: { CI: '1' } });
  if (install.code !== 0) return fail('install', install.out);

  result.step = 'next build';
  const build = await run(join(app, 'node_modules', '.bin', 'next'), ['build'], {
    cwd: app,
    env: { NEXT_TELEMETRY_DISABLED: '1', CI: '1', NEXT_PUBLIC_API_URL: FIXTURE_API_URL },
  });
  if (build.code !== 0) return fail('next build', build.out);
  if (!existsSync(join(app, '.next', 'BUILD_ID'))) return fail('next build', `${build.out}\nnext build exited 0 without .next/BUILD_ID`);

  result.step = 'api origin';
  if (!containsText(join(app, '.next', 'static'), FIXTURE_API_URL)) {
    return fail('api origin', `NEXT_PUBLIC_API_URL=${FIXTURE_API_URL} was set for next build but is not in .next/static: `
      + 'the packed packages no longer bake the API origin into the client bundle.');
  }

  result.step = 'og card';
  const card = findFile(join(app, '.next', 'server', 'app'), /^opengraph-image.*\.body$/);
  if (!card) return fail('og card', 'app/opengraph-image.tsx left no prerendered body in .next/server/app.');
  if (!readFileSync(card).subarray(0, 3).equals(JPEG_START)) {
    return fail('og card', `${relative(app, card)} is not a JPEG: @djangocfg/widget-ogimage could not load sharp in a built app and fell back to PNG.`);
  }

  result.step = 'languages';
  const page = readFileSync(join(app, '.next', 'server', 'app', 'index.html'), 'utf8');
  if (!/<span[^>]*aria-hidden="true"[^>]*><svg[^>]*viewBox="0 0 513 342"/.test(page)) {
    return fail('languages', 'the prerendered page has no flag in its language switcher: every page load would show an empty box first.');
  }
  if (!/<a [^>]*href="\/de"[^>]*hrefLang="de"/i.test(page)) return fail('languages', 'the prerendered page has no link to its other language.');

  result.step = 'first load';
  const weight = firstLoad(app, 'visitor');
  result.firstLoadKb = weight.kb;
  if (weight.problems.length) return fail('first load', weight.problems.join('\n'));
  if (weight.kb > FIRST_LOAD_KB) {
    return fail('first load', `app/visitor loads ${weight.kb} KB gzip of script first, the limit is ${FIRST_LOAD_KB}. The largest files:\n${weight.largest}\n`
      + 'Find what came in (often a barrel import or a package without "sideEffects"). Raise the limit only for something every page needs, and say so beside it.');
  }

  Object.assign(result, { green: true, step: 'done' });
  return finish(0);
}

/** The origin the fixture is built with; never contacted. */
const FIXTURE_API_URL = 'https://api.build-fixture.invalid';

/**
 * What an ordinary page may load before anybody clicks, KB gzip, polyfills for old browsers left out. Reached on 2026-12-27: 582. Of that the
 * markdown parser is 122, React and Next about 110. Before that day the closed assistant alone brought 317 more on a real site.
 */
const FIRST_LOAD_KB = 610;

/** Text found only in a part that must come on demand. It has to be in the build and not among the first files. */
const APART = {
  'the table of emoji names (widget-code)': 'white_check_mark',
  "the assistant's conversation (widget-chat)": 'tool-input',
  'the image viewer (widget-media)': 'yarl__',
};

/** The scripts a prerendered page names in its HTML: their size, and what is among them that should not be. */
export function firstLoad(app, page) {
  const html = readFileSync(join(app, '.next', 'server', 'app', `${page}.html`), 'utf8');
  const tags = [...html.matchAll(/<script\b[^>]*\ssrc="\/_next\/(static\/[^"?]+\.js)[^>]*>/g)].filter((m) => !/\snomodule\b/i.test(m[0]));
  const files = [...new Set(tags.map((m) => m[1]))].map((name) => {
    const code = readFileSync(join(app, '.next', name));
    return { name, kb: gzipSync(code).length / 1024, text: code.toString('utf8') };
  }).sort((a, b) => b.kb - a.kb);
  const problems = files.length ? [] : [`${page}.html names no script: the check reads the build wrongly`];
  for (const [what, mark] of Object.entries(APART)) {
    const at = files.find((f) => f.text.includes(mark));
    if (at) problems.push(`${what} loads with every page (${at.name}, ${Math.round(at.kb)} KB gzip)`);
    else if (!containsText(join(app, '.next', 'static'), mark)) problems.push(`${what}: "${mark}" is nowhere in the build, so this check proves nothing; choose another mark`);
  }
  return { kb: Math.round(files.reduce((n, f) => n + f.kb, 0)), problems, largest: files.slice(0, 6).map((f) => `  ${Math.round(f.kb)} KB ${f.name}`).join('\n') };
}

const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);

/** The first file under `dir` whose name matches. */
function findFile(dir, name) {
  if (!existsSync(dir)) return null;
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && name.test(entry.name)) return join(entry.parentPath, entry.name);
  }
  return null;
}

/** Whether any `.js` file under `dir` contains `text`. */
function containsText(dir, text) {
  if (!existsSync(dir)) return false;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() ? containsText(path, text) : entry.name.endsWith('.js') && readFileSync(path, 'utf8').includes(text)) return true;
  }
  return false;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
