import { createRequire } from 'node:module';
import { join } from 'node:path';

import consola from 'consola';

import type { NextConfig } from 'next';

/** Limits the native ISR/fetch payload cache, not Next's route/tag metadata or process RSS. */
export interface RuntimeCachePolicy {
  mode: 'memory-only';
  maxPayloadBytes: number;
}

interface RuntimeCacheContext {
  production: boolean;
  staticBuild: boolean;
  nextVersion: string | null;
  adapterFromEnvironment?: boolean;
}

// isrFlushToDisk is experimental; a peer dependency range alone is not
// evidence that the installed runtime implements the qualified behavior.
const QUALIFIED_NEXT_VERSIONS = new Set(['16.4.6', '16.5.1']);

function installedNextVersion(): string | null {
  try {
    const requireFromApp = createRequire(join(process.cwd(), 'package.json'));
    const manifest: unknown = requireFromApp('next/package.json');
    if (typeof manifest === 'object' && manifest !== null &&
        'name' in manifest && manifest.name === 'next' &&
        'version' in manifest && typeof manifest.version === 'string') {
      return manifest.version;
    }
  } catch {
    // Do not guess from a fallback peer or a declared version range.
  }
  return null;
}

function refuse(reason: string): never {
  throw new Error('runtimeCache: ' + reason);
}

/** Internal resolver; accepts a measured application runtime context for tests. */
export function applyRuntimeCachePolicy(
  config: NextConfig,
  policy: RuntimeCachePolicy,
  context: RuntimeCacheContext,
): NextConfig {
  if (!policy || policy.mode !== 'memory-only' ||
      !Number.isSafeInteger(policy.maxPayloadBytes) || policy.maxPayloadBytes <= 0) {
    refuse('memory-only requires a positive integer maxPayloadBytes');
  }
  if (Object.keys(policy).some((key) => key !== 'mode' && key !== 'maxPayloadBytes')) {
    refuse('unknown policy option; metadata budgets are not enforced by this preset');
  }
  if (!context.production || context.staticBuild || config.output !== 'standalone') {
    refuse('memory-only requires a production standalone build; omit it for dev or static export');
  }
  if (!context.nextVersion || !QUALIFIED_NEXT_VERSIONS.has(context.nextVersion)) {
    refuse('installed Next.js version is not qualified for memory-only (16.4.6, 16.5.1)');
  }

  const experimental = config.experimental;
  if (config.cacheHandler !== undefined || config.cacheHandlers !== undefined ||
      experimental?.cacheHandlers !== undefined || config.cacheComponents ||
      experimental?.cacheComponents || experimental?.ppr || experimental?.useCache) {
    refuse('memory-only cannot be combined with custom cache handlers or Cache Components');
  }
  if (config.adapterPath !== undefined || context.adapterFromEnvironment) {
    refuse('memory-only requires the native standalone runtime, not a custom deployment adapter');
  }
  if (config.cacheMaxMemorySize !== undefined &&
      config.cacheMaxMemorySize !== policy.maxPayloadBytes) {
    refuse('cacheMaxMemorySize conflicts with maxPayloadBytes');
  }
  if (experimental?.isrFlushToDisk !== undefined && experimental.isrFlushToDisk !== false) {
    refuse('experimental.isrFlushToDisk conflicts with memory-only');
  }

  return {
    ...config,
    cacheMaxMemorySize: policy.maxPayloadBytes,
    experimental: { ...experimental, isrFlushToDisk: false },
  };
}

export function configureRuntimeCache(config: NextConfig, policy: RuntimeCachePolicy): NextConfig {
  const context = {
    production: process.env.NODE_ENV === 'production',
    staticBuild: process.env.NEXT_PUBLIC_STATIC_BUILD === 'true',
    nextVersion: installedNextVersion(),
    adapterFromEnvironment: Boolean(process.env.NEXT_ADAPTER_PATH),
  };
  const result = applyRuntimeCachePolicy(config, policy, context);
  consola.info(
    'Next runtime cache: memory-only; Next ' + context.nextVersion +
    '; payload budget ' + policy.maxPayloadBytes +
    ' bytes; route/tag metadata and process RSS require separate bounds.',
  );
  return result;
}
