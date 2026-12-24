'use client';

import { QueryClient, QueryClientContext, QueryClientProvider } from '@tanstack/react-query';
import { Suspense, lazy, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '@djangocfg/api';
import type { MutationOptions } from '@tanstack/react-query';
import { useSession } from '@djangocfg/api/auth';

import type { ComponentType, ReactNode } from 'react';

/** Retries after a failure: none on a 4xx or a non-network error, up to this many on a network error or a 5xx. */
export const QUERY_MAX_RETRIES = 2;
/** How long a fetched query counts as fresh before a mount or a focus refetches it. */
export const QUERY_STALE_TIME_MS = 30_000;

/** How long after a session has ended a failed query may still have been sent with it. */
const SESSION_ENDED_MS = 15_000;
let sessionEndedAt = 0;

/** The query was sent with a session that has just ended. It is asked once more, as a guest: a public answer needs none. */
function lostItsSession(failureCount: number, error: unknown): boolean {
  if (failureCount > 0 || Date.now() - sessionEndedAt > SESSION_ENDED_MS || auth.isAuthenticated()) return false;
  // 401: the request that found out. AbortError: the others that were on their way with the same session.
  return statusOf(error) === 401 || (error as { name?: unknown } | null)?.name === 'AbortError';
}

function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const { statusCode, status } = error as { statusCode?: unknown; status?: unknown };
  if (typeof statusCode === 'number' && statusCode > 0) return statusCode;
  if (typeof status === 'number' && status > 0) return status;
  return null;
}

/**
 * Structural, not `instanceof`: a 5xx or a failed connection is worth another try; a 4xx, a response that failed
 * validation or a configuration error will fail the same way again. The exception is a query that lost its session
 * on the way: without the old token a public endpoint answers.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (lostItsSession(failureCount, error)) return true;
  if (failureCount >= QUERY_MAX_RETRIES) return false;
  const status = statusOf(error);
  if (status !== null) return status >= 500;
  const name = error instanceof Error ? error.name : '';
  return name === 'NetworkError' || name === 'TypeError';
}

/** A new QueryClient with django-cfg's defaults. One per mounted app: never at module scope (SSR). */
function appQueryOptions() {
  return {
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
        throwOnError: false,
        staleTime: QUERY_STALE_TIME_MS,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  };
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient(appQueryOptions());
}

// TanStack can invoke mutationFn after onMutate, a pause or a retry,
// even after clear(). Check the owner at each invocation, before fetch.
class SessionQueryClient extends QueryClient {
  private readonly owner: number;
  private readonly guarded = new WeakSet<Function>();

  constructor(owner: number) {
    super(appQueryOptions());
    this.owner = owner;
  }

  override defaultMutationOptions<T extends MutationOptions<any, any, any, any>>(options?: T): T {
    const defaults = super.defaultMutationOptions(options);
    const run = defaults.mutationFn;
    if (!run || this.guarded.has(run)) return defaults;
    const mutationFn: typeof run = (variables, context) => {
      if (auth.getSnapshot().sessionVersion !== this.owner) {
        throw new DOMException('Mutation belongs to a retired session', 'AbortError');
      }
      return run(variables, context);
    };
    this.guarded.add(mutationFn);
    return { ...defaults, mutationFn };
  }
}

/** `() => import('@tanstack/react-query-devtools')`: the app's own import, so the package is the app's choice. */
export type QueryDevtoolsLoader = () => Promise<{ ReactQueryDevtools: ComponentType<{ initialIsOpen?: boolean }> }>;

/** App lifetime for public/sign-in flows; session lifetime for a protected subtree. */
export type AppQueryScope = 'app' | 'session';

export interface AppQueryProviderProps {
  /** App scope only: the host's client wins and its defaults are used as they are. */
  queryClient?: QueryClient;
  /** A protected scope owns its client; external clients remain caller-owned in app scope. */
  queryScope?: AppQueryScope;
  /** React Query Devtools, rendered in development only and loaded lazily. */
  queryDevtools?: QueryDevtoolsLoader;
  children: ReactNode;
}

function QueryDevtools({ load }: { load: QueryDevtoolsLoader }) {
  const Devtools = useMemo(() => lazy(() => load().then((m) => ({ default: m.ReactQueryDevtools }))), [load]);
  return (
    <Suspense fallback={null}>
      <Devtools initialIsOpen={false} />
    </Suspense>
  );
}

/**
 * The app's QueryClient. `queryClient` wins; else a QueryClient already provided above is reused, so a page never
 * holds two caches; else one is created with `createAppQueryClient` for the life of this mount.
 */
export function AppQueryProvider({ queryScope = 'app', ...props }: AppQueryProviderProps) {
  return queryScope === 'session'
    ? <SessionQueryScope {...props} />
    : <AppLifetimeQueryProvider {...props} />;
}

function AppLifetimeQueryProvider({ queryClient, queryDevtools, children }: AppQueryProviderProps) {
  const outer = useContext(QueryClientContext);
  useEffect(() => auth.onSessionExpired(() => { sessionEndedAt = Date.now(); }), []);
  // Created once per mount even when unused: a QueryClient that is never provided holds nothing and starts nothing.
  const [own] = useState(createAppQueryClient);
  const devtools =
    queryDevtools && process.env.NODE_ENV !== 'production' ? <QueryDevtools load={queryDevtools} /> : null;

  const client = queryClient ?? (outer ? null : own);
  if (client === null) {
    return (
      <>
        {children}
        {devtools}
      </>
    );
  }
  return (
    <QueryClientProvider client={client}>
      {children}
      {devtools}
    </QueryClientProvider>
  );
}

/**
 * Mounted below AuthProvider: the selected cookie namespace and API origin
 * are already configured. Remount query observers with the owned client,
 * not AuthProvider or the sign-in flow. Never adopt an external cache
 * whose lifetime we cannot own.
 */
function SessionQueryScope({ queryClient, ...props }: AppQueryProviderProps) {
  const outer = useContext(QueryClientContext);
  const { sessionVersion } = useSession();
  if (queryClient || outer) {
    throw new Error('Session query scope requires an owned QueryClient. Use app scope with a host-owned client and identity lifecycle instead.');
  }
  return <SessionQueryEpoch key={sessionVersion} owner={sessionVersion} {...props} />;
}

function SessionQueryEpoch({ owner, queryDevtools, children }: AppQueryProviderProps & { owner: number }) {
  const [client] = useState(() => new SessionQueryClient(owner));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // StrictMode replays mount effects without discarding this client.
      // Retire only a truly unmounted epoch, not the replayed effect.
      queueMicrotask(() => {
        if (mounted.current) return;
        void client.cancelQueries();
        client.clear();
      });
    };
  }, [client]);

  return (
    <QueryClientProvider client={client}>
      {children}
      {queryDevtools && process.env.NODE_ENV !== 'production' ? <QueryDevtools load={queryDevtools} /> : null}
    </QueryClientProvider>
  );
}
