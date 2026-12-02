/**
 * What npm knows about a package. Registry reads and bounded visibility polling.
 *
 * Plan reads are cached; post-publish visibility reads are not. Only poll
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
export async function isOnRegistry(name, version) {
  const { code, out } = await run('npm', ['view', `${name}@${version}`, 'version', '--prefer-online'], { timeout: 20_000 });
  if (code === 0) return out.trim() === version;
  return /E404|404 Not Found|No match found/i.test(out) ? false : null;
}

export async function latestVersion(name) {
  const versions = await publishedVersions(name);
  return versions?.length ? versions[versions.length - 1] : null;
}

/** npm account name, or null when not logged in. */
export async function whoami() {
  const { code, out } = await run('npm', ['whoami'], { timeout: 15_000 });
  return code === 0 ? out.trim() : null;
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
    const checked = await mapLimit(pending, 4, async (member) => ({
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
