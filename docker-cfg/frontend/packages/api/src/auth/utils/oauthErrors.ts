import type { OAuthErrorCodeEnum, OAuthProviderEnum } from '../../_api/models';
import { formatAuthError } from './errors';

/** A provider the server can offer. Derived from the generated enum, so a new backend provider is a type error until it gets an adapter. */
export type OAuthProviderId = OAuthProviderEnum;

/** Every `error` value the OAuth endpoints can return (closed set from the OpenAPI schema). */
export type OAuthErrorCode = OAuthErrorCodeEnum;

/** Failures the browser detects itself, before or instead of a server answer. */
export type OAuthClientErrorCode = 'cancelled' | 'unknown_provider';

export type OAuthFailureCode = OAuthErrorCode | OAuthClientErrorCode;

export interface OAuthFailure {
  /** Set when the cause is one the UI can explain; absent for transport faults. */
  code?: OAuthFailureCode;
  /** English text for callers without a translator: server prose, else a generic sentence. */
  message: string;
  /** Only when the address was refused (`registration_closed`, `link_not_allowed`): the one that the provider has just proved. For the person's own screen, not for logs. */
  email?: string;
}

// Written out and not read from the generated schema, which would bring zod to every page. A code the backend adds is a type error here.
const SERVER_CODES: Readonly<Record<OAuthErrorCode, true>> = {
  oauth_disabled: true,
  github_oauth_disabled: true,
  origin_not_allowed: true,
  missing_redirect_uri: true,
  invalid_state: true,
  oauth_exchange_failed: true,
  invalid_id_token: true,
  email_missing: true,
  email_not_verified: true,
  hosted_domain_not_allowed: true,
  account_inactive: true,
  link_not_allowed: true,
  registration_closed: true,
  rate_limited: true,
  provider_unavailable: true,
  server_error: true,
  not_found: true,
  second_factor_required: true,
  already_linked: true,
};

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

/**
 * Read `{error, error_description}` off a thrown API error.
 *
 * The transport keeps the parsed body on `response`; `formatAuthError` alone
 * would surface the machine code (`invalid_state`) as if it were prose.
 */
export const readOAuthFailure = (err: unknown, fallback: string): OAuthFailure => {
  const body = record(record(err)?.response);
  const code = body?.error;
  if (typeof code === 'string' && Object.hasOwn(SERVER_CODES, code)) {
    const description = body?.error_description;
    return {
      code: code as OAuthErrorCode,
      message: typeof description === 'string' && description ? description : fallback,
      ...(typeof body?.email === 'string' && body.email ? { email: body.email } : {}),
    };
  }
  return { message: formatAuthError(err, fallback) };
};
