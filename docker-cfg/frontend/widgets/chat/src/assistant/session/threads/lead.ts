import { ChatHttpError } from '../../wire/transport';
import type { VisitorStore } from './visitor';

/** The card's form (`LeadForm` of the blocks, restated here: a session never imports a drawing layer). */
export interface LeadFormBody {
  name?: string;
  email?: string;
  phone?: string;
  note?: string;
  consent: true;
  consent_version: string;
  consent_language?: string;
  page?: string;
}

export interface LeadConfig {
  baseUrl: string;
  /** The chat mount without a trailing slash, e.g. `/cfg/chat`. */
  mount: string;
  threadId: string;
  form: LeadFormBody;
  /** A signed-in user's bearer; without one the visitor token of `store` is sent. */
  getToken?: () => string | null | undefined;
  store?: VisitorStore;
  trailingSlash?: boolean;
  fetch?: typeof globalThis.fetch;
}

/**
 * Send the `request_human` card's form to django-cfg (`POST <mount>/threads/<id>/handoff/`): contact goes here, never into the chat. Resolves the
 * stored request (`201` new, `200` the one already stored for this thread); rejects with a `ChatHttpError` whose `code` the card shows.
 */
export async function submitLead(config: LeadConfig): Promise<{ id: string; state: string }> {
  const { baseUrl, mount, threadId, trailingSlash = true } = config;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const bearer = config.getToken?.();
  const visitor = config.store?.token();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  else if (visitor) headers['X-Visitor-Token'] = visitor;
  const call = config.fetch ?? fetch;
  const response = await call(`${baseUrl}${mount}/threads/${encodeURIComponent(threadId)}/handoff${trailingSlash ? '/' : ''}`, {
    method: 'POST',
    credentials: 'omit',
    headers,
    body: JSON.stringify(config.form),
  });
  if (!response.ok) {
    const body: { code?: unknown } | null = await response.json().catch(() => null);
    const code = typeof body?.code === 'string' ? body.code : response.status === 429 ? 'rate_limited' : 'failed';
    throw new ChatHttpError(response.status, code as ChatHttpError['code']);
  }
  return (await response.json()) as { id: string; state: string };
}
