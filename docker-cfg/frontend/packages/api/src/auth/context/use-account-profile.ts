'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cfgAccountsProfileRetrieve } from '../../_api/endpoints';
import type { User } from '../../_api/models';
import { hasApiOrigin } from '../../runtime/api-origin';
import { auth } from '../../runtime/auth';
import { clearProfileCache, getCachedProfile, setCachedProfile } from '../hooks/useProfileCache';
import { useSession } from '../hooks/useSession';
import { authTrace } from '../trace';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface ProfileState {
  version: number;
  profile: User | undefined;
  loading: boolean;
  error: Error | null;
}
interface ProfileRead {
  version: number;
  controller: AbortController;
  promise: Promise<User | undefined>;
}
const empty = (version: number): ProfileState => ({ version, profile: undefined, loading: false, error: null });

/** Profile reads, cached data and render visibility share the store's principal lifetime. */
export function useAccountProfile() {
  const session = useSession();
  const [state, setState] = useState<ProfileState>(() => empty(-1));
  const [isHydrated, setHydrated] = useState(false);
  const current = useRef(state);
  const read = useRef<ProfileRead | null>(null);
  const sequence = useRef(0);
  const mounted = useRef(false);

  const publish = useCallback((next: ProfileState) => {
    current.current = next;
    setState(next);
  }, []);

  useClientLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sequence.current += 1;
      read.current?.controller.abort();
      read.current = null;
    };
  }, []);

  useClientLayoutEffect(() => {
    // The hydration snapshot is anonymous for one commit; the live store owns cache admission.
    const live = auth.getSnapshot();
    if (current.current.version !== live.sessionVersion) {
      if (read.current?.version !== live.sessionVersion) {
        sequence.current += 1;
        read.current?.controller.abort();
        read.current = null;
      }
      const initialHydration = current.current.version === -1;
      const profile = initialHydration && live.isAuthenticated ? getCachedProfile() ?? undefined : undefined;
      if (!live.isAuthenticated) clearProfileCache();
      publish({ ...empty(live.sessionVersion), profile });
    }
    authTrace('accounts.hydrated', { cached: Boolean(current.current.profile) });
    setHydrated(true);
  }, [session.sessionVersion, publish]);

  const refreshProfile = useCallback((options?: { callerId?: string; force?: boolean }): Promise<User | undefined> => {
    const owner = auth.getSnapshot();
    if (!owner.isAuthenticated || !hasApiOrigin()) return Promise.resolve(undefined);
    if (!options?.force && read.current?.version === owner.sessionVersion) return read.current.promise;

    const id = ++sequence.current;
    read.current?.controller.abort();
    const controller = new AbortController();
    const previous = current.current.version === owner.sessionVersion ? current.current : empty(owner.sessionVersion);
    publish({ ...previous, loading: true, error: null });
    const ownsRead = () => {
      const live = auth.getSnapshot();
      return mounted.current && id === sequence.current && live.isAuthenticated && live.sessionVersion === owner.sessionVersion;
    };
    const promise = (async () => {
      try {
        const profile = await cfgAccountsProfileRetrieve({ signal: controller.signal, validation: 'strict' });
        if (!ownsRead()) return undefined;
        if (owner.principalId !== null && String(profile.id) !== owner.principalId) {
          throw new Error('Profile does not belong to the current session');
        }
        publish({ version: owner.sessionVersion, profile, loading: false, error: null });
        setCachedProfile(profile);
        return profile;
      } catch (error) {
        if (!ownsRead()) return undefined;
        const failure = error instanceof Error ? error : new Error('Failed to fetch profile');
        publish({ ...current.current, loading: false, error: failure });
        throw failure;
      } finally {
        if (id === sequence.current) read.current = null;
      }
    })();
    read.current = { version: owner.sessionVersion, controller, promise };
    return promise;
  }, [publish]);

  const clearProfile = useCallback(() => {
    sequence.current += 1;
    read.current?.controller.abort();
    read.current = null;
    publish(empty(auth.getSnapshot().sessionVersion));
    clearProfileCache();
  }, [publish]);

  const visible = session.isAuthenticated && state.version === session.sessionVersion;
  return {
    profile: visible ? state.profile : undefined,
    profileError: visible ? state.error : null,
    isLoadingProfile: visible && state.loading,
    isHydrated,
    refreshProfile,
    clearProfile,
  };
}
