#!/usr/bin/env node
// The shared workflow base and shared rules, vendored read-only into a project.
//
//   manifest [--base <dir>] [--rules <dir>] --version <v>   maintainer: write <base>/manifest.json
//   sync [--base <dir>] [--rules <dir>] --kind <frontend|django|frontend=<dir>,django=<dir>> [--project .]
//                                                        vendor into @workflow/base and @rules/shared, write the lock
//   check [--project .]                                  fail on a local edit, a missing or extra file, a stale lock
//
// <rules> holds django/ and frontend/ (public: rules/shared, private: the rules source).
// --base defaults to this script's folder, --rules to the rules beside it.
// Only Markdown is vendored from the rules. Node >= 22, no dependencies.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const KINDS = ['django', 'frontend'];
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string' }, rules: { type: 'string' }, version: { type: 'string' }, kind: { type: 'string' }, project: { type: 'string', default: '.' } },
});
const cmd = positionals[0];

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const posix = (p) => p.split(sep).join('/');
function walk(dir, keep = () => true) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name !== '.DS_Store')
    .map((e) => posix(relative(dir, join(e.parentPath, e.name))))
    .filter(keep)
    .sort();
}
const isMd = (f) => f.endsWith('.md');
const fail = (msg) => { console.error(`practice: ${msg}`); process.exit(1); };
const need = (v, name) => v ?? fail(`--${name} is required`);
// --kind frontend | django | frontend=<dir>,django=<dir> (dirs relative to --project).
const DEFAULT_RULES = join('@rules', 'shared');
function parseKinds(spec) {
  const kinds = {};
  for (const part of spec.split(',')) {
    const [kind, dir] = part.split('=');
    if (!KINDS.includes(kind) || kinds[kind]) fail(`--kind takes ${KINDS.join(' or ')}, optionally =<dir>, each once`);
    kinds[kind] = dir ?? DEFAULT_RULES;
  }
  if (new Set(Object.values(kinds)).size !== Object.keys(kinds).length) fail('each kind needs its own rules folder');
  return kinds;
}
// Defaults: this script's folder is the base; the rules sit beside it in a release
// (workflow/base -> rules/shared) or in the source (@workflow/base -> @rules).
const HERE = dirname(fileURLToPath(import.meta.url));
const baseDir = () => resolve(values.base ?? HERE);
function rulesDir() {
  if (values.rules) return resolve(values.rules);
  for (const dir of [join(baseDir(), '..', '..', 'rules', 'shared'), join(baseDir(), '..', '..', '@rules')]) {
    if (KINDS.some((k) => existsSync(join(dir, k)))) return resolve(dir);
  }
  return fail('--rules is required (no rules/shared or @rules with django/ or frontend/ beside the base)');
}

function build(base, rules) {
  const files = {};
  for (const f of walk(base, (f) => f !== 'manifest.json')) files[`base/${f}`] = sha(join(base, f));
  for (const kind of KINDS) for (const f of walk(join(rules, kind), isMd)) files[`rules/${kind}/${f}`] = sha(join(rules, kind, f));
  return files;
}

if (cmd === 'manifest') {
  const base = baseDir(), rules = rulesDir();
  const manifest = { version: need(values.version, 'version'), files: build(base, rules) };
  writeFileSync(join(base, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`manifest ${manifest.version}: ${Object.keys(manifest.files).length} files`);
} else if (cmd === 'sync') {
  const base = baseDir(), rules = rulesDir();
  const kinds = parseKinds(need(values.kind, 'kind'));
  const project = resolve(values.project);
  const manifestFile = join(base, 'manifest.json');
  if (!existsSync(manifestFile)) fail(`${manifestFile} is missing: sync from a release, or run manifest first`);
  // A rules folder is replaced wholesale, so refuse one that is not a rules-only folder inside the project
  // (a mistyped `frontend=<app dir>` once emptied a whole app).
  for (const rel of Object.values(kinds)) {
    const dest = resolve(project, rel);
    const inside = relative(project, dest);
    if (!inside || inside.startsWith('..') || resolve(dest) === resolve(dest, '/')) fail(`--kind folder ${rel} must be a subfolder of the project`);
    // A symlink is only unlinked, its target is untouched.
    const other = lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink() ? [] : walk(dest, (f) => !isMd(f));
    if (other.length) fail(`--kind folder ${rel} holds non-Markdown files (${other.slice(0, 3).join(', ')}): not a rules folder, nothing changed`);
  }
  const destBase = join(project, '@workflow', 'base');
  rmSync(destBase, { recursive: true, force: true });
  mkdirSync(destBase, { recursive: true });
  cpSync(base, destBase, { recursive: true, filter: (src) => !src.endsWith('.DS_Store') });
  for (const [kind, rel] of Object.entries(kinds)) {
    const destRules = join(project, rel);
    if (lstatSync(destRules, { throwIfNoEntry: false })) rmSync(destRules, { recursive: true, force: true });
    for (const f of walk(join(rules, kind), isMd)) {
      mkdirSync(join(destRules, f, '..'), { recursive: true });
      cpSync(join(rules, kind, f), join(destRules, f));
    }
  }
  const { version } = JSON.parse(readFileSync(manifestFile, 'utf8'));
  writeFileSync(join(project, '@workflow', 'practice.lock'), `${JSON.stringify({ version, kinds, manifest: sha(manifestFile) }, null, 2)}\n`);
  console.log(`synced ${version} (${Object.keys(kinds).join(', ')}) into ${project}; review the diff, then commit`);
} else if (cmd === 'check') {
  const project = resolve(values.project);
  const lockFile = join(project, '@workflow', 'practice.lock');
  const manifestFile = join(project, '@workflow', 'base', 'manifest.json');
  if (!existsSync(lockFile)) fail('no @workflow/practice.lock: run sync');
  if (!existsSync(manifestFile)) fail('no @workflow/base/manifest.json: run sync');
  const lock = JSON.parse(readFileSync(lockFile, 'utf8'));
  const kinds = lock.kinds ?? { [lock.kind]: DEFAULT_RULES };
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const problems = [];
  if (lock.manifest !== sha(manifestFile) || lock.version !== manifest.version) problems.push(`lock ${lock.version} does not match the vendored base ${manifest.version}`);
  const want = new Map();
  for (const [key, hash] of Object.entries(manifest.files)) {
    if (key.startsWith('base/')) want.set(join('@workflow', 'base', key.slice(5)), hash);
    for (const [kind, rel] of Object.entries(kinds)) {
      if (key.startsWith(`rules/${kind}/`)) want.set(join(rel, key.slice(`rules/${kind}/`.length)), hash);
    }
  }
  for (const [file, hash] of want) {
    const abs = join(project, file);
    if (!existsSync(abs)) problems.push(`missing ${file}`);
    else if (sha(abs) !== hash) problems.push(`edited ${file} (change it upstream)`);
  }
  const have = walk(join(project, '@workflow', 'base'), (f) => f !== 'manifest.json').map((f) => join('@workflow', 'base', f));
  for (const rel of Object.values(kinds)) {
    if (lstatSync(join(project, rel), { throwIfNoEntry: false })?.isSymbolicLink()) problems.push(`${rel} is a link, not a vendored copy: run sync`);
    have.push(...walk(join(project, rel), isMd).map((f) => join(rel, f)));
  }
  for (const file of have) if (!want.has(file)) problems.push(`extra ${file} (custom work belongs in @workflow/custom or @rules/custom)`);
  if (problems.length) fail(`${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  console.log(`practice ${manifest.version} (${Object.keys(kinds).join(', ')}): ${want.size} files match`);
} else {
  console.log('usage: practice.mjs manifest|sync|check (see the header of this file)');
  process.exit(cmd ? 2 : 0);
}
