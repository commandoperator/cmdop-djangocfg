/**
 * What npm knows about a package. Registry reads and bounded visibility polling.
 *
 * General version-history reads are cached; exact tagged plan and post-publish visibility reads are not. Only poll
 * after publish has accepted the batch, never between individual publishes.
 */

import { mapLimit, run } from './ui.mjs';

const cache = new Map();

/**
 * Published versions, oldest first. `[]` when never published — npm answers
 * E404 for that, which is a fact, not a failure. `null` when the registry could
 * not be reached, so callers can tell "no versions" from "no answer".
 */
export async function publishedVersions(name) {
  if (cache.has(name)) return cache.get(name);
  const { code, out } = await run('npm', ['view', name, 'versions', '--json'], { timeout: 20_000 });
  let result = null;
  if (code === 0) {
    try {
      const parsed = JSON.parse(out);
      result = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      result = null;
    }
  } else if (/E404|404 Not Found|is not in this registry/i.test(out)) {
    result = [];
  }
  cache.set(name, result);
  return result;
}

export async function isPublished(name, version) {
  const versions = await publishedVersions(name);
  return versions === null ? null : versions.includes(version);
}

/**
 * Whether `name@version` is on the registry RIGHT NOW. Uncached, unlike
 * `publishedVersions`: that one is for planning, this one is for checking a
 * result. `null` means no answer, not "missing".
 */
export async function isOnRegistry(name, version, { fetchImpl = fetch } = {}) {
  // The immutable public release and its host finalizer use npmjs.org.
  // Read one exact version rather than spawn npm and download its full history.
  // Only an explicit 404 at that endpoint proves absence; all other failures
  // and identity mismatches are unknown, never permission to upload.
  if (!/^@djangocfg\/[a-z0-9-]+$/.test(name)
    || !/^[0-9][0-9A-Za-z.+-]{0,127}$/.test(version)) return null;
  try {
    const response = await fetchImpl(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`,
      {
        redirect: 'error',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (response.status === 404) return false;
    if (response.status !== 200) return null;
    const doc = await response.json();
    return doc?.name === name && doc?.version === version
      && typeof doc?.dist?.integrity === 'string' && doc.dist.integrity.length > 0
      ? true : null;
  } catch {
    return null;
  }
}

export const VISIBILITY_TIMEOUT_MS = 15 * 60_000;

/**
 * npm acceptance and read visibility are separate events. Probe only the
 * acknowledged batch, retain the unresolved subset, and bound the wait by
 * elapsed time (plus the final bounded probe). A registry error is not proof
 * of absence or permission to publish again.
 */
export async function waitForRegistryVisibility(members, {
  check = isOnRegistry,
  timeoutMs = VISIBILITY_TIMEOUT_MS,
  intervalMs = 10_000,
  now = () => performance.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  onProgress = () => {},
} = {}) {
  const started = now();
  let pending = [...members];
  let previous = -1;
  let attempts = 0;
  while (pending.length) {
    attempts++;
    const checked = await mapLimit(pending, 8, async (member) => ({
      member,
      visible: await check(member.name, member.version),
    }));
    pending = checked.filter(({ visible }) => visible !== true).map(({ member }) => member);
    if (pending.length !== previous) {
      onProgress({ confirmed: members.length - pending.length, pending: pending.length });
      previous = pending.length;
    }
    const remaining = timeoutMs - (now() - started);
    if (!pending.length || remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
  }
  return { pending, attempts, elapsedMs: now() - started };
}
