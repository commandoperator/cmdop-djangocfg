import { tellAnalytics } from '../../../chat/utils/site-analytics';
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
  getToken?: () => string | null | undefined | Promise<string | null | undefined>;
  store?: VisitorStore;
  trailingSlash?: boolean;
  fetch?: typeof globalThis.fetch;
}

/**
 * Send the `request_human` card's form to django-cfg (`POST <mount>/threads/<id>/handoff/`): contact goes here, never into the chat. Resolves the
 * stored request (`201` new, `200` the one already stored for this thread); rejects with a `ChatHttpError` whose `code` the card shows.
 */
export async function submitLead(config: LeadConfig): Promise<{ id: string; state: string }> {
  const { status, body } = await post<{ id: string; state: string }>(config, 'handoff', config.form);
  if (status === 201) tellAnalytics('generate_lead'); // 200 is the one stored before
  return body;
}

// A second press answers the first result: one request is told once.
const sent = new Set<string>();

/** The press of Send on a `request_confirm` card (`RequestSend` of the blocks). */
export interface RequestConfig extends Omit<LeadConfig, 'form'> {
  requestId: string;
  body: object;
}

/**
 * Send the request shown on a card (`POST <mount>/threads/<id>/requests/<request id>/`). The server sends the text it stored with the card. A second
 * press answers the first result. Rejects with a `ChatHttpError`; then nothing was sent and the same card can be tried again.
 */
export async function sendRequest(config: RequestConfig): Promise<{ state: 'sent' | 'refused' | 'later'; reference?: string; reason?: string }> {
  const { body } = await post<{ state: 'sent' | 'refused' | 'later'; reference?: string; reason?: string }>(
    config, `requests/${encodeURIComponent(config.requestId)}`, config.body,
  );
  if (body.state === 'sent' && !sent.has(config.requestId)) {
    sent.add(config.requestId);
    tellAnalytics('assistant_request_sent');
  }
  return body;
}

async function post<T>(config: Omit<LeadConfig, 'form'>, path: string, body: object): Promise<{ status: number; body: T }> {
  const { baseUrl, mount, threadId, trailingSlash = true } = config;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const bearer = await config.getToken?.();
  const visitor = config.store?.token();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  else if (visitor) headers['X-Visitor-Token'] = visitor;
  const call = config.fetch ?? fetch;
  const response = await call(`${baseUrl}${mount}/threads/${encodeURIComponent(threadId)}/${path}${trailingSlash ? '/' : ''}`, {
    method: 'POST',
    credentials: 'omit',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const problem: { code?: unknown } | null = await response.json().catch(() => null);
    const code = typeof problem?.code === 'string' ? problem.code : response.status === 429 ? 'rate_limited' : 'failed';
    throw new ChatHttpError(response.status, code as ChatHttpError['code']);
  }
  return { status: response.status, body: (await response.json()) as T };
}
