"use client";

// The namespace, not `{ z }`: some bundlers cannot take the named object apart and ship all of zod, every language of its messages included.
import * as z from 'zod';
import { User } from '../../_api/generated/models/user.zod';
import { auth } from '../../runtime/auth';
import { authCookieKeys } from '../../runtime/keys';
import { authLogger as profileLogger } from '../utils/logger';
import { decodeBase64, encodeBase64 } from './useBase64';

import { admissionOf } from '../../runtime/session-admission';

const CACHE_VERSION = 3;
const DEFAULT_TTL = 14_400_000;

export interface ProfileCacheOptions {
  /** Four hours by default. */
  ttl?: number;
}

const CachedProfile = z.object({
  version: z.literal(CACHE_VERSION),
  principalId: z.string().min(1),
  admission: z.string().regex(/^[0-9a-f]{32}$/),
  issuer: z.string().nullable(),
  data: User,
  timestamp: z.number().finite(),
  ttl: z.number().finite().nonnegative(),
});

function readCache(): z.output<typeof CachedProfile> | null {
  try {
    if (typeof window === 'undefined') return null;
    const current = auth.getSnapshot();
    if (!current.isAuthenticated || current.principalId === null) {
      clearProfileCache();
      return null;
    }
    const binding = admissionOf(current.accessToken, auth.getRefreshToken());
    const raw = localStorage.getItem(authCookieKeys().profileCache);
    if (!raw) return null;
    const parsed = CachedProfile.safeParse(JSON.parse(decodeBase64(raw)));
    if (!parsed.success || !binding || binding.principal !== current.principalId
      || parsed.data.admission !== binding.id || parsed.data.issuer !== (binding.issuer ?? null)
      || parsed.data.principalId !== current.principalId
      || String(parsed.data.data.id) !== current.principalId) {
      clearProfileCache();
      return null;
    }
    return parsed.data;
  } catch {
    clearProfileCache();
    return null;
  }
}

/** Only the same live admission and principal may reuse a stored profile. */
export function getCachedProfile(): User | null {
  const cached = readCache();
  if (!cached) return null;
  if (Date.now() - cached.timestamp > cached.ttl) {
    clearProfileCache();
    return null;
  }
  return cached.data;
}

/** An opaque/custom-claim token can use a fresh profile, but cannot persist an identity binding. */
export function setCachedProfile(profile: User, options?: ProfileCacheOptions): void {
  try {
    if (typeof window === 'undefined') return;
    const current = auth.getSnapshot();
    if (!current.isAuthenticated || current.principalId === null || String(profile.id) !== current.principalId) return;
    const binding = admissionOf(current.accessToken, auth.getRefreshToken());
    if (!binding || binding.principal !== current.principalId) return;
    const cached: z.input<typeof CachedProfile> = {
      version: CACHE_VERSION,
      admission: binding.id,
      issuer: binding.issuer ?? null,
      principalId: current.principalId,
      data: profile,
      timestamp: Date.now(),
      ttl: options?.ttl ?? DEFAULT_TTL,
    };
    localStorage.setItem(authCookieKeys().profileCache, encodeBase64(JSON.stringify(cached)));
  } catch {
    profileLogger.debug('Profile cache write unavailable');
  }
}

export function clearProfileCache(): void {
  try {
    if (typeof window !== 'undefined') localStorage.removeItem(authCookieKeys().profileCache);
  } catch {
    profileLogger.debug('Profile cache removal unavailable');
  }
}

export function hasValidCache(): boolean {
  return getCachedProfile() !== null;
}

export function getCacheMetadata(): {
  exists: boolean;
  age?: number;
  ttl?: number;
  expiresIn?: number;
} | null {
  const cached = readCache();
  if (!cached) return { exists: false };
  const age = Date.now() - cached.timestamp;
  return { exists: true, age, ttl: cached.ttl, expiresIn: Math.max(0, cached.ttl - age) };
}
