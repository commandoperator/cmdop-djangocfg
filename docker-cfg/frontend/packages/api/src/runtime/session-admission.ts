export const tokenClaims = (token: string | null): Record<string, unknown> | null => {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return claims !== null && typeof claims === 'object' && !Array.isArray(claims)
      ? claims as Record<string, unknown> : null;
  } catch {
    return null;
  }
};
export const principalOf = (token: string | null): string | null => {
  const id = tokenClaims(token)?.user_id;
  if (typeof id === 'string' && id.trim()) return id;
  return typeof id === 'number' && Number.isSafeInteger(id) ? String(id) : null;
};
// Compare only within the active cookie namespace. Decoded claims can retire
// local caches, never grant access. SimpleJWT omits iss when unconfigured.
export const admissionOf = (access: string | null, refresh: string | null) => {
  const a = tokenClaims(access);
  const r = tokenClaims(refresh);
  if (a?.token_type !== 'access' || r?.token_type !== 'refresh') return null;
  const id = a.cfg_session_id;
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || r.cfg_session_id !== id) return null;
  if (a.iss !== r.iss || (a.iss !== undefined && (typeof a.iss !== 'string' || !a.iss.trim()))) return null;
  const principal = principalOf(access);
  if (principal === null || principal !== principalOf(refresh)) return null;
  return { id, issuer: a.iss, principal };
};

// Cookie writes are separate. Never refresh from the other half of a
// different admission, even on a cold load between those writes.
export function conflictingPair(access: string | null, refresh: string | null): boolean {
  if (!access || !refresh) return false;
  const a = tokenClaims(access);
  const r = tokenClaims(refresh);
  const left = principalOf(access);
  const right = principalOf(refresh);
  if (left !== null && right !== null && left !== right) return true;
  if (a?.cfg_session_id === undefined && r?.cfg_session_id === undefined) return false;
  return a?.cfg_session_id !== r?.cfg_session_id || a?.iss !== r?.iss
    || a?.token_type !== 'access' || r?.token_type !== 'refresh';
}
