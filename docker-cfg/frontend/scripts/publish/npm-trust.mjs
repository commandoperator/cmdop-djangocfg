#!/usr/bin/env node
/**
 * One-time npm setup for Trusted Publishing, run by a package owner with 2FA.
 *
 *   node scripts/publish/npm-trust.mjs             trust the publish workflow for every package
 *   node scripts/publish/npm-trust.mjs --lock      then: require 2FA and disallow tokens
 *   --dry-run      print the commands, run nothing
 *   --from <pkg>   start at this package (after a stop)
 *
 * The package list is the publisher's own (publish.config.mjs), never a copy.
 *
 * Trust: `npm trust github <pkg> --repo … --file … --env … --allow-publish --yes`
 * (npm >= 11.15). npm asks for 2FA on the first call and offers to skip it for
 * five minutes; its docs ask for a 2 s pause between calls. A package must
 * already exist on npm, and may have only one trust configuration: one already
 * trusting this workflow is skipped, a different one stops the run (revoke it
 * with `npm trust revoke <pkg> --id <id>` first).
 *
 * Lock: `npm access set mfa=publish <pkg>`, which is the "Require two-factor
 * authentication and disallow tokens" setting (libnpmaccess sets
 * publish_requires_tfa=true, automation_token_overrides_tfa=false). Trusted
 * Publishing keeps working; tokens stop. Run it only after a release from the
 * workflow has succeeded.
 *
 * Stops at the first error and prints what is done and how to continue.
 */

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import config from '../../publish.config.mjs';
import { matches, loadWorkspace } from './lib/workspace.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = 'commandoperator/cmdop-djangocfg';
const WORKFLOW = 'npm-publish.yml';
const ENVIRONMENT = 'npm';
const NPM_MIN = [11, 15, 0];
const PAUSE_MS = 2_000;

function parseArgs(argv) {
  const opts = { dryRun: false, lock: false, from: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--lock') opts.lock = true;
    else if (a === '--from') { opts.from = argv[++i]; if (!opts.from) throw new Error('--from needs a package'); }
    else throw new Error(`Unknown option "${a}"`);
  }
  return opts;
}

function npmVersion() {
  const r = spawnSync('npm', ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function atLeast(version, min) {
  const v = (version ?? '0.0.0').split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i] > min[i];
  return true;
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const quote = (a) => (/^[\w@/.,=:-]+$/.test(a) ? a : `'${a}'`);

/** The existing trust configurations of a package, or null when npm gave no answer. */
function trustList(pkg) {
  const r = spawnSync('npm', ['trust', 'list', pkg, '--json'], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
  if (r.status !== 0) return null;
  try {
    const parsed = JSON.parse(r.stdout || '[]');
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return null;
  }
}

function isOurs(entry) {
  const text = JSON.stringify(entry);
  return text.includes(REPO) && text.includes(WORKFLOW);
}

function isPublished(pkg) {
  const r = spawnSync('npm', ['view', pkg, 'name'], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() === pkg;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ws = loadWorkspace(ROOT, config);
  let packages = ws.members.map((m) => m.name);
  if (opts.from) {
    const at = ws.members.findIndex((m) => matches(m, opts.from));
    if (at < 0) throw new Error(`--from ${opts.from}: not a publishable package`);
    packages = packages.slice(at);
  }

  const commandFor = (pkg) => (opts.lock
    ? ['access', 'set', 'mfa=publish', pkg]
    : ['trust', 'github', pkg, '--repo', REPO, '--file', WORKFLOW, '--env', ENVIRONMENT, '--allow-publish', '--yes']);

  const version = npmVersion();
  if (!opts.lock && !atLeast(version, NPM_MIN)) {
    const msg = `npm ${version ?? '(not found)'} is too old: \`npm trust\` needs npm >= ${NPM_MIN.join('.')}. Run: npm install -g npm@11`;
    if (!opts.dryRun) throw new Error(msg);
    console.log(`! ${msg}\n`);
  }

  console.log(`${opts.lock ? 'Lock (require 2FA, disallow tokens)' : `Trust ${REPO} ${WORKFLOW} (env ${ENVIRONMENT})`}: ${packages.length} package(s)${opts.dryRun ? ' [dry-run]' : ''}\n`);
  if (opts.dryRun) {
    for (const pkg of packages) console.log(`npm ${commandFor(pkg).map(quote).join(' ')}`);
    return;
  }

  const done = [];
  const stop = (pkg, why) => {
    console.error(`\n✗ ${pkg}: ${why}`);
    console.error(`Done (${done.length}): ${done.join(', ') || 'none'}`);
    console.error(`Continue with: make ${opts.lock ? 'npm-trust-lock' : 'npm-trust'} FROM=${pkg}`);
    process.exit(1);
  };

  for (const [i, pkg] of packages.entries()) {
    if (i) await sleep(PAUSE_MS);
    if (!opts.lock) {
      if (!isPublished(pkg)) stop(pkg, 'not on npm yet — publish it once by hand, then trust it');
      // Only a shortcut for reruns: when list gives no answer, create anyway;
      // npm refuses a second configuration, which stops the run.
      const existing = trustList(pkg) ?? [];
      if (existing.some(isOurs)) { console.log(`= ${pkg}: already trusted`); done.push(pkg); continue; }
      if (existing.length) stop(pkg, `has another trust configuration — npm trust list ${pkg}; npm trust revoke ${pkg} --id <id>`);
    }
    console.log(`→ npm ${commandFor(pkg).map(quote).join(' ')}`);
    const r = spawnSync('npm', commandFor(pkg), { stdio: 'inherit' });
    if (r.status !== 0) stop(pkg, `npm exited ${r.status ?? r.signal}`);
    done.push(pkg);
  }
  console.log(`\n✓ ${done.length} package(s) ${opts.lock ? 'locked' : 'trusted'}`);
  if (opts.lock) console.log('Check one package on npmjs.com → Settings → Publishing access shows "disallow tokens".');
}

main().catch((err) => {
  console.error(`✗ ${err.message}`);
  process.exit(1);
});
