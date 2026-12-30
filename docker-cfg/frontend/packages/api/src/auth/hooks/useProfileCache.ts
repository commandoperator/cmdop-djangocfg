"use client";

import type { User } from '../../_api/generated/models/user.zod';
import { CFG } from '../../_api/generated/runtime/cfg';
import { auth } from '../../runtime/auth';
import { authCookieKeys } from '../../runtime/keys';
import { authLogger as profileLogger } from '../utils/logger';
import { decodeBase64, encodeBase64 } from './useBase64';

import { admissionOf } from '../../runtime/session-admission';

const CACHE_VERSION = 4;
const DEFAULT_TTL = 14_400_000;

export interface ProfileCacheOptions {
  /** Four hours by default. */
  ttl?: number;
}

interface CachedProfile {
  version: typeof CACHE_VERSION;
  /** The contract that `data` was fetched under: a profile kept from before an update may lack what the page draws now. */
  contract: string;
  principalId: string;
  admission: string;
  issuer: string | null;
  data: User;
  timestamp: number;
  ttl: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * By hand and not by the schema: it is read while the page starts, and the schema would bring zod to every page. We wrote it ourselves, from an answer
 * of the same contract, so this looks for a broken or a foreign entry and not for every field.
 */
function isCachedProfile(value: unknown): value is CachedProfile {
  if (!isRecord(value) || !isRecord(value.data)) return false;
  const { data } = value;
  return value.version === CACHE_VERSION && value.contract === CFG.contract
    && typeof value.principalId === 'string' && value.principalId !== ''
    && typeof value.admission === 'string' && /^[0-9a-f]{32}$/.test(value.admission)
    && (value.issuer === null || typeof value.issuer === 'string')
    && Number.isFinite(value.timestamp) && Number.isFinite(value.ttl) && Number(value.ttl) >= 0
    && Number.isInteger(data.id)
    && [data.email, data.full_name, data.initials, data.display_username].every((text) => typeof text === 'string');
}

function readCache(): CachedProfile | null {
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
    const cached: unknown = JSON.parse(decodeBase64(raw));
    if (!isCachedProfile(cached) || !binding || binding.principal !== current.principalId
      || cached.admission !== binding.id || cached.issuer !== (binding.issuer ?? null)
      || cached.principalId !== current.principalId
      || String(cached.data.id) !== current.principalId) {
      clearProfileCache();
      return null;
    }
    return cached;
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
    const cached: CachedProfile = {
      version: CACHE_VERSION,
      contract: CFG.contract,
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
