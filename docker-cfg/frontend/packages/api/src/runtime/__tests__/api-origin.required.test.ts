// @vitest-environment jsdom
/**
 * The build-time rule in @djangocfg/nextjs (`config/utils/api-origin-check.ts`) agrees with this resolver about what
 * counts as configured. If the resolver's order changes, this parity test fails: change both together. (A refused
 * request is already logged as a console error by `request-diagnostics.ts`.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkApiOrigin } from '../../../../nextjs/src/config/utils/api-origin-check';
import { resetRuntimeSlots } from './reset-runtime';

type Env = { api?: string; proxy?: string; staticBuild?: boolean };

function setEnv(env: Env): void {
  vi.stubEnv('NEXT_PUBLIC_API_URL', env.api);
  vi.stubEnv('NEXT_PUBLIC_API_PROXY_URL', env.proxy);
  vi.stubEnv('NEXT_PUBLIC_STATIC_BUILD', env.staticBuild ? 'true' : undefined);
}

const load = () => import('../api-origin');

beforeEach(() => {
  vi.resetModules();
  resetRuntimeSlots();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the build rule and the resolver agree', () => {
  const cases: [string, Env, string | undefined][] = [
    ['nothing', {}, undefined],
    ['empty API_URL', { api: '' }, undefined],
    ['API_URL', { api: 'https://api.example.com' }, undefined],
    ['same-origin API_URL', { api: '/apix' }, undefined],
    ['static build', { staticBuild: true }, undefined],
    ['empty proxy', { proxy: '' }, undefined],
    ['proxy path', { proxy: '/apix' }, undefined],
    ['proxy URL', { proxy: 'https://proxy.example.com' }, undefined],
    ['declared origin', {}, 'https://api.example.com'],
    ['declared origin over an empty env', { api: '' }, 'https://api.example.com'],
  ];

  for (const [name, env, declared] of cases) {
    it(name, async () => {
      setEnv(env);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { configureApi, hasApiOrigin } = await load();
      if (declared) configureApi({ apiUrl: declared });
      const build = checkApiOrigin({ option: declared, apiUrl: env.api, proxyUrl: env.proxy, staticBuild: env.staticBuild });
      expect(build.status === 'ok').toBe(hasApiOrigin());
    });
  }
});
