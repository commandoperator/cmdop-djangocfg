import { beforeEach, expect, it } from 'vitest';
import { resetPage } from '../../../smoke/harness';

beforeEach(resetPage);

it('validates SSR configuration without retaining a per-request policy or creating auth state', async () => {
  const { configureAuthCookies, auth } = await import('../auth');
  configureAuthCookies({ mode: 'isolated', namespace: 'first_request' });
  configureAuthCookies({ mode: 'isolated', namespace: 'second_request' });
  expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth.cookies'))).toBeUndefined();
  expect(Reflect.get(globalThis, Symbol.for('djangocfg.api.auth'))).toBeUndefined();
  expect(auth.getServerSnapshot()).toMatchObject({ status: 'anonymous', accessToken: null });
  expect(() => configureAuthCookies({ mode: 'isolated', namespace: 'INVALID' })).toThrow(TypeError);
});
