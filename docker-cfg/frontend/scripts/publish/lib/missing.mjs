/**
 * `publish`: publish exactly the committed versions npm lacks.
 *
 * This is the CI mode. Versions were decided and committed by `bump` (which
 * already left unchanged widgets at their published version), so here nothing
 * is bumped and nothing is compared by content: a row is published if and
 * only if npm does not have its version yet. Re-running the same tag is a
 * no-op, not an "already on npm" failure.
 */

import { isOnRegistry } from './registry.mjs';
import { mapLimit } from './ui.mjs';

/** Marks rows already on npm as skipped. Throws when the registry gave no answer. */
export function keepMissing(rows) {
  const unknown = rows.filter((r) => r.publish && r.onNpm === null);
  if (unknown.length) {
    throw new Error(`Registry unreachable — cannot tell what is missing: ${unknown.map((r) => r.member.name).join(', ')}`);
  }
  for (const r of rows) {
    if (r.publish && r.onNpm === true) {
      r.publish = false;
      r.skipReason = 'skip: already on npm';
    }
  }
  return rows;
}


/** Qualify the immutable tagged versions as one bounded read-only batch. */
export async function checkMissing(rows, { check = isOnRegistry } = {}) {
  await mapLimit(rows.filter((row) => row.publish), 8, async (row) => {
    row.onNpm = await check(row.member.name, row.to);
  });
  return keepMissing(rows);
}


/** The source preparer chooses versions; the publisher never changes them. */
export function assertPublishContext(ws, opts, env) {
  if (opts.bump !== 'none' || opts.packages || opts.widgets || opts.all
    || !opts.registry || !opts.build || opts.group || opts.only.length || opts.skip.length) {
    throw new Error('Publish accepts the complete committed workspace only; use plan/bump to prepare versions');
  }
  const names = new Set();
  for (const member of ws.members) {
    if (!/^@djangocfg\/[a-z0-9-]+$/.test(member.name)
      || !/^\d+\.\d+\.\d+$/.test(member.version) || names.has(member.name)) {
      throw new Error('Invalid or duplicate committed package identity');
    }
    names.add(member.name);
  }
  if (opts.dryRun) return;
  const repo = 'commandoperator/cmdop-djangocfg';
  const ref = env.GITHUB_REF ?? '';
  const match = /^refs\/tags\/npm-v(\d+\.\d+\.\d+)$/.exec(ref);
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== repo
    || env.GITHUB_WORKFLOW_REF !== `${repo}/.github/workflows/npm-publish.yml@${ref}`
    || !match || !env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
    || !ws.members.some(member => member.version === match[1])) {
    throw new Error('Publish only from the canonical immutable npm tag workflow; use make npm-release at the maintainer root');
  }
}
