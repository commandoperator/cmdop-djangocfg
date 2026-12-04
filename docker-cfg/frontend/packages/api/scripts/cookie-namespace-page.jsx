// Entry for the synthetic browser gate. The package specifiers resolve through the built manifest.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { auth, configureAuthCookies } from '@djangocfg/api';
import { AuthProvider, useAuth, useSession } from '@djangocfg/api/auth';
import { auth as clientAuth, cfgAccountsProfileRetrieve } from '@djangocfg/api/clients';
import { useCfgAccountsOtpConsentPolicyRetrieve } from '@djangocfg/api/hooks';
import { cfgStorage } from '@djangocfg/api/storage';
import { djangocfg } from '@djangocfg/analytics';

const mode = new URLSearchParams(location.search).get('mode');
const cookies = { mode: 'isolated', namespace: 'release_candidate' };
const config = { apiUrl: location.origin, ...(mode === 'isolated' ? { cookies } : {}),
  ...(mode === 'sso' ? { sso: { authHost: 'parent.cookie.test' } } : {}) };
const sdk = window.cookieGate = {
  eagerImportsDidNotReadSession: Reflect.get(globalThis, Symbol.for('djangocfg.api.auth')) === undefined,
  signIn: pair => clientAuth.setSession(pair),
  clear: () => auth.clearSession(),
  clearAll: () => cfgStorage.clearAll({ all: true }),
  directBootstrap: () => configureAuthCookies(cookies),
  refresh: async () => { await auth.refreshNow(); },
  profile: async () => { await cfgAccountsProfileRetrieve({ credentials: 'include' }); },
  selected: token => auth.getToken() === token && clientAuth.getToken() === token,
  sameSnapshot: () => auth.getSnapshot() === clientAuth.getSnapshot(),
};
const telemetry = djangocfg({
  ingestPath: '/fixture/collect',
  getAuthToken: () => auth.getToken(),
  getRequestCredentials: () => auth.getRequestCredentials('include'),
});
sdk.flushMetrics = final => { telemetry.event({ event_name: 'proof', props: {} }); telemetry.flush(final); };
function Probe() {
  const current = useAuth();
  const snapshot = useSession();
  const consent = useCfgAccountsOtpConsentPolicyRetrieve({ query: { enabled: false } });
  sdk.hookRequest = async () => { await consent.refetch(); };
  sdk.ssoEnabled = current.sso?.enabled === true;
  return <output data-session={current.status} data-snapshot={snapshot.status}>{current.status}</output>;
}
const router = { push() {}, replace() {}, prefetch() {}, back() {}, forward() {}, refresh() {} };
createRoot(document.getElementById('root')).render(
  <AppRouterContext.Provider value={router}>
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider config={config}><Probe /></AuthProvider>
    </QueryClientProvider>
  </AppRouterContext.Provider>,
);
