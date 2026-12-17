#!/usr/bin/env node
/**
 * One publisher, two versioning groups. Maintainers plan and commit versions;
 * the immutable public CI tag builds and publishes only missing versions.
 * Local pack and dry-run never upload. No token, OTP or bump-during-upload path.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import config from '../../publish.config.mjs';
import { runGates } from './lib/gates.mjs';
import { isPublished, publishedVersions, VISIBILITY_TIMEOUT_MS, waitForRegistryVisibility } from './lib/registry.mjs';
import { BUMPS, bump as bumpVersion, compare } from './lib/semver.mjs';
import { build, copyBuilt, publishOne, stage, stageDir } from './lib/stage.mjs';
import { checkMissing, assertPublishContext } from './lib/missing.mjs';
import { c, log, mapLimit, run, table } from './lib/ui.mjs';
import { loadWorkspace, select, writeVersion } from './lib/workspace.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ── plan ─────────────────────────────────────────────────────────────────────

function bumpKindFor(group, opts) {
  if (group.name === 'packages' && opts.packages) return opts.packages;
  if (group.name === 'widgets' && opts.widgets) return opts.widgets;
  return opts.bump;
}

/**
 * The target version of every member, and whether this run publishes it.
 * Writes nothing.
 */
async function makePlan(ws, opts) {
  const selected = new Set(select(ws, opts));
  if (opts.onlyMissing) {
    for (const group of ws.groups) {
      if (group.versioning === 'synced' && group.members.some(m => m.version !== group.masterMember.version)) {
        throw new Error(`Unsynchronized committed versions in ${group.name}`);
      }
    }
    return checkMissing(ws.members.map(member => ({
      member, from: member.version, to: member.version,
      publish: selected.has(member), onNpm: null,
    })));
  }
  const rows = [];

  for (const g of ws.groups) {
    const kind = bumpKindFor(g, opts);

    // A synced group moves as one, so its target is decided once, from the
    // master, and every member takes it whether or not its own files changed.
    let syncedTarget;
    if (g.versioning === 'synced') {
      syncedTarget = await targetFor(g.masterMember, kind, opts);
    }

    for (const m of g.members) {
      const isSelected = selected.has(m);
      const target = g.versioning === 'synced'
        ? syncedTarget
        : (isSelected ? await targetFor(m, kind, opts) : m.version);

      const onNpm = opts.registry ? await isPublished(m.name, target) : null;
      rows.push({ member: m, from: m.version, to: target, publish: isSelected, onNpm });
    }
  }
  if (opts.contentCheck ?? (opts.registry && !opts.all)) await skipUnchanged(rows, opts);
  return rows;
}

/**
 * Leave a widget whose tarball would be identical to the published one at its
 * current version: republishing burns a version and makes every consumer
 * re-resolve for no change. Decided here, in the plan, so `bump` writes the
 * same versions `publish` would publish, and a committed bump never names a
 * version nobody will publish. A synced group is exempt: one version by policy.
 */
async function skipUnchanged(rows, opts) {
  const { contentChanged } = await import('./lib/content.mjs');
  for (const r of rows.filter((x) => x.publish && x.member.versioning === 'independent')) {
    if (await contentChanged(r.member) === false) {
      r.publish = false;
      r.skipReason = 'skip: identical to npm';
      r.to = r.from;
      r.onNpm = opts.registry ? await isPublished(r.member.name, r.to) : null;
    }
  }
}

async function targetFor(member, kind, opts) {
  if (BUMPS.includes(kind)) return bumpVersion(member.version, kind);
  if (kind !== 'auto') return member.version;
  // `auto`: keep the local version if npm does not have it yet, else bump.
  const pub = await isPublished(member.name, member.version);
  if (pub === null) throw new Error(`Registry unreachable — cannot decide "auto" for ${member.name}`);
  return pub ? bumpVersion(member.version, 'patch') : member.version;
}

function printPlan(rows, opts) {
  table(
    rows.map((r) => {
      const version = r.from === r.to ? r.to : `${c.dim(r.from)} → ${c.bold(r.to)}`;
      let state;
      if (r.skipReason) state = c.dim(r.skipReason);
      else if (!r.publish) state = c.dim(r.from === r.to ? 'skip' : 'skip (version moves with group)');
      else if (r.onNpm === true) state = opts.dryRun ? c.yellow('left out: already on npm') : c.red('BLOCKED: already on npm');
      else if (r.onNpm === false) state = c.green(opts.dryRun ? 'publish (dry-run)' : 'publish');
      else state = c.yellow('publish (registry unknown)');
      return [c.dim(r.member.group), r.member.name, version, state];
    }),
    ['group', 'package', 'version', 'action'],
  );
}

// ── commands ─────────────────────────────────────────────────────────────────

async function cmdList(ws, opts) {
  const rows = await mapLimit(ws.members, 6, async (m) => {
    let latest = c.dim('—');
    let state = '';
    if (opts.registry) {
      const versions = await publishedVersions(m.name);
      if (versions === null) { latest = c.yellow('?'); state = c.yellow('registry unreachable'); }
      else if (!versions.length) { latest = c.dim('never'); state = c.cyan('unpublished'); }
      else {
        latest = versions.filter((v) => !v.includes('-')).sort(compare).at(-1) ?? versions.at(-1);
        const cmp = compare(m.version, latest);
        state = cmp === 0 ? c.green('published') : cmp > 0 ? c.cyan('ahead of npm') : c.red('behind npm');
      }
    }
    return [c.dim(m.group), m.name, m.version, latest, state, m.hasBuild ? c.dim('build') : ''];
  });
  table(rows, ['group', 'package', 'local', 'npm', 'state', '']);
  for (const g of ws.groups) {
    for (const s of g.skipped) log.info(`${c.dim(g.name)} ${s.short}: not published (${s.reason})`);
  }
}

async function cmdBump(ws, opts) {
  runGates(ROOT);
  if (opts.onlyMissing) throw new Error('bump: --only-missing is a publish mode');
  if (opts.bump === 'none' && !opts.packages && !opts.widgets) {
    throw new Error('bump: say how — --bump patch|minor|major|auto, or --packages/--widgets per group');
  }
  // No per-row registry lookup (bump publishes nothing), but the content check
  // still reads npm unless --no-registry or --all says otherwise.
  const rows = await makePlan(ws, { ...opts, registry: false, contentCheck: opts.registry && !opts.all });
  const changes = rows.filter((r) => r.from !== r.to);
  if (!changes.length) { log.ok('Nothing to bump'); return; }
  for (const r of changes) writeVersion(r.member, r.to);
  log.head('Versions written');
  table(changes.map((r) => [c.dim(r.member.group), r.member.name, `${c.dim(r.from)} → ${c.bold(r.to)}`]));
}

async function cmdPublish(ws, opts) {
  // Authorization and immutable manifest identity precede even registry reads.
  // The actual npm OIDC exchange remains the authority for the upload.
  assertPublishContext(ws, opts, process.env);
  if (!opts.dryRun) {
    const dirty = await run('git', ['status', '--porcelain', '--untracked-files=all', '--', '.'], { cwd: ROOT });
    if (dirty.code !== 0 || dirty.out.trim()) throw new Error('Publish requires a clean tagged source tree');
  }
  runGates(ROOT);
  log.ok(opts.dryRun ? 'Local package rehearsal — no uploads' : 'npm Trusted Publishing (OIDC)');

  const planStarted = performance.now();
  const plan = await makePlan(ws, { ...opts, onlyMissing: true });
  log.info(`Release phase plan: ${Math.round(performance.now() - planStarted)} ms`);
  const members = plan.filter(r => r.publish).map(r => r.member);
  printPlan(plan, opts);
  if (!members.length) { log.ok('Every committed version is already on npm'); return; }

  const resolved = new Map(plan.map(r => [r.member.name, r.to]));
  const stageStarted = performance.now();
  stage(ws, members, resolved);
  log.info(`Release phase stage: ${Math.round(performance.now() - stageStarted)} ms`);
  const buildStarted = performance.now();
  const buildFailed = await build(ws, members);
  log.info(`Release phase build: ${Math.round(performance.now() - buildStarted)} ms`);
  if (buildFailed.length) throw new Error(`Build failed: ${buildFailed.join(', ')}`);

  const uploadStarted = performance.now();
  const results = await mapLimit(members, 4, async member => {
    const started = performance.now();
    const result = await publishOne(ws, member, { dryRun: opts.dryRun });
    log.info(`Release phase ${opts.dryRun ? 'pack' : 'upload'} ${member.name}: ${Math.round(performance.now() - started)} ms`);
    if (result.ok) log.ok(`${member.name}@${member.version}`);
    else log.err(`${member.name}@${member.version} (${result.log})`);
    return result;
  });
  log.info(`Release phase ${opts.dryRun ? 'packs' : 'uploads'}: ${Math.round(performance.now() - uploadStarted)} ms`);
  const failed = results.filter(r => !r.ok);
  if (failed.length) {
    for (const result of failed) {
      console.log(c.red(`\n=== ${result.member.name} ===`));
      console.log(result.out.trim().split('\n').slice(-12).join('\n'));
    }
    log.warn(`Stage kept at ${ws.config.tmpDir}; reconcile exact versions before any retry`);
    throw new Error(`${failed.length} of ${results.length} failed`);
  }

  if (!opts.dryRun) {
    const { pending, elapsedMs } = await waitForRegistryVisibility(members, {
      onProgress: ({ confirmed, pending }) => log.info(`Registry visible: ${confirmed}/${members.length}; pending ${pending}`),
    });
    log.info(`Release phase visibility: ${Math.round(elapsedMs)} ms`);
    if (pending.length) {
      log.warn(`Accepted uploads not yet visible after ${Math.round(elapsedMs / 1000)}s (budget ${VISIBILITY_TIMEOUT_MS / 60_000} min): ${pending.map(m => `${m.name}@${m.version}`).join(', ')}`);
      log.warn('Do NOT re-publish or move the tag. Resume exact registry verification.');
      throw new Error(`REGISTRY_VISIBILITY_PENDING: ${pending.length} of ${members.length} accepted uploads not yet verified`);
    }
  }
  log.ok(opts.dryRun ? `Rehearsed ${results.length} package(s); nothing uploaded` : `Published and verified ${results.length} package(s)`);
  if (!opts.keepTmp) rmSync(join(ROOT, ws.config.tmpDir), { recursive: true, force: true });
}

/**
 * `pack`: build every member exactly as `publish` would and write the tarballs to
 * `~/.djangocfg-local/` with a unique prerelease version, so a consumer can install
 * unpublished code through its own pnpm (peers resolve in the consumer: one React,
 * one copy of each package). Touches neither npm nor the working tree's versions.
 * The consumer side is `supervisor/django-cfg/djangocfg-local.mjs`.
 * `--out <dir>` writes elsewhere: the build fixture (scripts/build-fixture.mjs) packs into its own job dir.
 */
async function cmdPack(ws, opts) {
  runGates(ROOT);
  const members = select(ws, opts);
  const base = ws.groups[0].masterMember.version.split('-')[0];
  const version = `${base}-local.${Date.now()}`;
  const resolved = new Map(ws.members.map((m) => [m.name, m.version]));
  for (const m of members) resolved.set(m.name, version);

  stage(ws, members, resolved);
  for (const m of members) {
    const file = join(ws.rootDir, ws.config.tmpDir, m.group, m.short, 'package.json');
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    pkg.version = version;
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  }
  // --no-build packs the dist/ already built (a member without one fails); it never ships a package without it.
  const failed = opts.build ? await build(ws, members) : copyBuilt(ws, members);
  if (failed.length) throw new Error(`${opts.build ? 'Build failed' : 'No built dist/ (drop --no-build)'}: ${failed.join(', ')}`);

  const out = opts.out ? resolve(opts.out) : join(homedir(), '.djangocfg-local');
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (f.endsWith('.tgz')) rmSync(join(out, f));
  const packages = {};
  for (const m of members) {
    const r = await run('npm', ['pack', '--pack-destination', out, '--silent'], { cwd: stageDir(ws, m), timeout: 180_000 });
    if (r.code !== 0) throw new Error(`${m.name}: npm pack failed\n${r.out}`);
    packages[m.name] = join(out, r.out.trim().split('\n').at(-1));
    log.ok(`${m.name}@${version}`);
  }
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify({ version, createdAt: new Date().toISOString(), packages }, null, 2)}\n`);
  rmSync(join(ROOT, ws.config.tmpDir), { recursive: true, force: true });
  log.ok(`Packed ${members.length} package(s) → ${out}`);
}

// ── args ─────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const opts = { only: [], skip: [], bump: 'none', build: true, registry: true, keepTmp: false, dryRun: false, all: false, onlyMissing: false };
  const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
  let command;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    if (a === '-h') { command = 'help'; continue; }
    if (!a.startsWith('--')) { if (command) throw new Error(`Unexpected argument "${a}"`); command = a; continue; }
    switch (a) {
      case '--bump': opts.bump = next(); break;
      case '--packages': opts.packages = next(); break;
      case '--widgets': opts.widgets = next(); break;
      case '--only': opts.only.push(...list(next())); break;
      case '--skip': opts.skip.push(...list(next())); break;
      case '--group': opts.group = next(); break;
      case '--all': opts.all = true; break;
      case '--only-missing': opts.onlyMissing = true; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--no-build': opts.build = false; break;
      case '--no-registry': opts.registry = false; break;
      case '--keep-tmp': opts.keepTmp = true; break;
      case '--out': opts.out = next(); break;
      case '--help': case '-h': command = 'help'; break;
      default: throw new Error(`Unknown option "${a}"`);
    }
  }
  if (opts.onlyMissing) {
    if (opts.bump !== 'none' || opts.packages || opts.widgets) throw new Error('--only-missing publishes committed versions; it takes no --bump/--packages/--widgets');
    if (opts.all) throw new Error('--only-missing and --all contradict each other');
    if (!opts.registry) throw new Error('--only-missing needs the registry');
  }
  return { command: command ?? 'help', opts };
}

function help() {
  console.log(`
  list       local vs npm
  plan       read-only version plan; --only-missing checks committed versions
  bump       write versions only (prepare and review the commit)
  publish    CI tag only: build and upload missing committed versions
             --dry-run rehearses packaging without uploading
  pack       local test tarballs, never upload
  clean      remove the generated stage

  Source preparation: --bump patch|minor|major|auto
    --packages <kind> --widgets <kind> --only a,b --skip a,b --group <name>
    --all (include unchanged widgets) --no-registry
  Local packaging: --no-build (pack the dist/ already built), --keep-tmp, --out <dir>

  Maintainers release from the canonical repository root:
    make npm-release BUMP=patch
  Never bump versions inside a publish or use local login/OTP to upload.
`);
}

// ── main ─────────────────────────────────────────────────────────────────────

try {
  const { command, opts } = parseArgs(process.argv.slice(2));
  if (command === 'help') { help(); process.exit(0); }
  const ws = loadWorkspace(ROOT, config);
  switch (command) {
    case 'list': await cmdList(ws, opts); break;
    case 'plan': printPlan(await makePlan(ws, opts), opts); break;
    case 'bump': await cmdBump(ws, opts); break;
    case 'publish': await cmdPublish(ws, opts); break;
    case 'pack': await cmdPack(ws, opts); break;
    case 'clean': rmSync(join(ROOT, config.tmpDir), { recursive: true, force: true }); log.ok('Stage removed'); break;
    default: throw new Error(`Unknown command "${command}"`);
  }
} catch (err) {
  log.err(err.message);
  process.exit(1);
}
