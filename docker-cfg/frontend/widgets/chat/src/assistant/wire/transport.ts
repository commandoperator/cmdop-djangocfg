import type { Attachment, ServerDictation } from '../../chat/core';
import { createServerDictation } from './dictation';
import { decodeFrame, IDLE_MS, type ChatContext, type Frame } from './frames';
import { parseSSE, StreamLostError } from './parse-sse';

/** Problem codes the API answers before a stream starts (CONTRACT.md "Auth and errors"). */
export type RejectCode = 'unauthorized' | 'forbidden' | 'sign_in_required' | 'busy' | 'invalid' | 'rate_limited' | 'unavailable' | 'not_found' | 'already_given' | 'too_large' | 'unsupported_type' | 'failed';

/** The request was refused before any frame: nothing ran, so a retry with the same `client_id` is safe. */
export class ChatHttpError extends Error {
  readonly status: number;
  readonly code: RejectCode;
  /** Seconds from `Retry-After`, for 429. */
  readonly retryAfter?: number;
  /** The problem body's `field`: the input an `invalid` is about (`text`, `context`, `attachments`, a context key). */
  readonly field?: string;
  /** The problem body's `detail`. django-cfg puts the check's code here for a refused turn (`too_long`, `too_short`, `not_allowed`); elsewhere a sentence for a developer. Never shown. */
  readonly detail?: string;

  constructor(status: number, code: RejectCode, retryAfter?: number, problem?: { field?: string; detail?: string }) {
    super(`chat ${status} ${code}`);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.field = problem?.field;
    this.detail = problem?.detail;
  }
}

/** The session is not there (never was, or it is someone else's: the API answers both with a 404). The host forgets the remembered id. */
export class ThreadNotFoundError extends Error {
  constructor() {
    super('chat thread not found');
  }
}

/** No answer at all (offline, DNS, reset before the response): nothing is known to have run. */
export class ChatNetworkError extends Error {
  constructor() {
    super('chat network error');
  }
}

export interface SendInput {
  /** The session this message goes to (set by the session layer; read by `streamUrl`). Absent for an anonymous host. */
  threadId?: string;
  text: string;
  clientId: string;
  context?: ChatContext;
  /** Files the user attached, already stored by the host's `upload`. Absent when none. */
  attachments?: readonly Attachment[];
  /** The model id chosen in the composer (an alias such as `fast`). Absent when the host offers no choice. */
  model?: string;
  /** The chat draws what the agent does (`AssistantChat steps`): ask the server for the steps. */
  steps?: boolean;
  signal: AbortSignal;
  /** Hears each frame's run position (the SSE `id:`), so a lost stream can resume after the last one seen. */
  onEventId?: (id: number) => void;
}

/** Where a reconnect picks an answer up: the last run position seen and how much of its text is held. */
export interface AttachInput {
  threadId: string;
  messageId: string;
  /** The last SSE `id:` seen; only later steps and parts are sent. */
  after: number;
  /** The answer text already held, in UTF-16 code units (a JavaScript `string.length`). */
  textOffset: number;
  /** As in `SendInput`. */
  steps?: boolean;
  signal: AbortSignal;
  onEventId?: (id: number) => void;
}

export interface CancelInput {
  threadId: string;
  messageId: string;
}

/** Opens one run and yields its frames. The adapter owns the meaning; tests and stories supply a scripted one. */
export interface ChatTransport {
  open(input: SendInput): AsyncGenerator<Frame>;
  /**
   * Follow an answer already being written, from storage (`GET .../messages/<id>/stream/?after=&text_offset=`): a reconnect after the
   * stream was lost. The server sends `run` (with `resume`), the text past the offset, the steps and parts past `after`, then the closing
   * frame; a cancelled answer ends without one. Absent: the transport cannot resume, and a lost stream is reconciled from the stored thread.
   */
  attach?(input: AttachInput): AsyncGenerator<Frame>;
  /** Ask the server to stop an answer (`POST .../messages/<id>/cancel/`): the user pressed Stop. Best effort, never throws. */
  cancel?(input: CancelInput): Promise<void>;
  /** Can the chat answer just now (`GET <mount>/status/`)? `false` only when the server says so; no route, no network, anything unclear: `true`. Never throws. */
  available?(input: { kind?: string; signal?: AbortSignal }): Promise<boolean>;
  /** The server writes a recorded dictation down and finds its language (`POST <mount>/dictation/`), when `status/` says so. Absent: only the browser dictates. */
  dictation?: ServerDictation;
}

export interface TransportConfig {
  /** API origin, no trailing slash; prefixes a relative `streamUrl`. The stream is called directly, never through a Next rewrite. */
  baseUrl: string;
  /** Where one run is opened: a path or URL, or a function read per request (a thread id in the path). Absent: the legacy `/apix/chat/v1/stream` (anonymous hosts only; a signed-in host with sessions always sets this). */
  streamUrl?: string | ((input: SendInput) => string);
  /** Where a lost answer is followed again (`.../messages/<id>/stream/`). Absent: no `attach`; a lost stream is reconciled. */
  attachUrl?: (input: { threadId: string; messageId: string }) => string;
  /** Where an answer is stopped (`.../messages/<id>/cancel/`). Absent: no `cancel`; Stop only closes the connection. */
  cancelUrl?: (input: { threadId: string; messageId: string }) => string;
  /** Where the server says whether the chat can answer (`<mount>/status/`). Absent: no `available`. */
  statusUrl?: string;
  /** Where a recorded dictation is written down (`<mount>/dictation/`). Needs `statusUrl`, which says whether it is there. Absent: no `dictation`. */
  dictationUrl?: string;
  /** Runs before a recording is sent (a visitor who has not written yet has no token). A rejection counts as a failed upload. */
  beforeDictation?: () => Promise<unknown>;
  /**
   * Ask for steps (`?steps=1`) on every send and follow. `AssistantChat` with its line asks by itself; set this for a chat of your own that
   * registers a `run` renderer. A server that does not know the parameter ignores it.
   */
  steps?: boolean;
  /** The request body. Absent: `{text, client_id, context?, attachments?: [{id}], model?}`; files go by id only, the server knows the rest. */
  buildBody?: (input: SendInput) => unknown;
  /** The bearer token, read per request; the header only, never the query string. Signed-in hosts. */
  getToken?: () => string | null | undefined;
  /** Anonymous hosts: an opaque token the host stores, sent as `x-visitor-token`. No cookie is assumed, no history is fetched. */
  visitorToken?: () => string | null | undefined;
  /** Context headers every generated-client request already carries (`accept-language`, `x-timezone`, `x-client-time`, `x-client-id`): `auth.clientHeaders()`. On the server it has no id and sends none. */
  contextHeaders?: () => Record<string, string>;
  /** More headers per request (a CSRF token). Wins over the ones above. */
  headers?: () => Record<string, string>;
  idleMs?: number;
  /** Replaces `fetch` for the stream: add auth, a CSRF token, credentials. */
  streamFetch?: typeof fetch;
  /** @deprecated Use `streamFetch`. */
  fetch?: typeof fetch;
}

const CODES: readonly string[] = ['unauthorized', 'forbidden', 'sign_in_required', 'busy', 'invalid', 'rate_limited', 'unavailable', 'not_found', 'already_given', 'too_large', 'unsupported_type'];
/** A server may name a bad request its own way; these read as `invalid`. */
const INVALID: readonly string[] = ['validation_error'];

/** `field` and `detail` of a problem body, when they are strings. */
function problemOf(body: unknown): { field?: string; detail?: string } {
  if (typeof body !== 'object' || body === null) return {};
  const { field, detail } = body as { field?: unknown; detail?: unknown };
  return { ...(typeof field === 'string' ? { field } : {}), ...(typeof detail === 'string' ? { detail } : {}) };
}

/** The HTTP status that a client's error carries, whatever the client calls it. */
export function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { statusCode, status, response } = error as { statusCode?: unknown; status?: unknown; response?: { status?: unknown } };
  return [statusCode, status, response?.status].find((value): value is number => typeof value === 'number');
}

function rejectCode(status: number, body: unknown): RejectCode {
  const code = typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : undefined;
  if (typeof code === 'string' && CODES.includes(code)) return code as RejectCode;
  if (typeof code === 'string' && INVALID.includes(code)) return 'invalid';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'busy';
  if (status === 400 || status === 422) return 'invalid';
  if (status === 413) return 'too_large';
  if (status === 415) return 'unsupported_type';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'unavailable';
  return 'failed';
}

const LEGACY_STREAM = '/apix/chat/v1/stream';

export function createTransport(config: TransportConfig): ChatTransport {
  const call = config.streamFetch ?? config.fetch ?? fetch;
  const absolute = (target: string) => (/^https?:\/\//.test(target) ? target : `${config.baseUrl}${target}`);
  const asking = (input: { steps?: boolean }) => config.steps ?? input.steps === true;
  const headersOf = (json: boolean) => {
    const headers = new Headers(json ? { 'content-type': 'application/json' } : {});
    const token = config.getToken?.();
    const visitor = config.visitorToken?.();
    if (visitor) headers.set('x-visitor-token', visitor);
    for (const [key, value] of Object.entries(config.contextHeaders?.() ?? {})) headers.set(key, value);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    for (const [key, value] of Object.entries(config.headers?.() ?? {})) headers.set(key, value);
    return headers;
  };
  /** One SSE response to its frames; refusals before the stream become `ChatHttpError`. */
  async function* framesOf(request: () => Promise<Response>, signal: AbortSignal, onEventId?: (id: number) => void): AsyncGenerator<Frame> {
    let response: Response;
    try {
      response = await request();
    } catch {
      if (signal.aborted) return;
      throw new ChatNetworkError();
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const wait = Number(response.headers.get('retry-after'));
      throw new ChatHttpError(response.status, rejectCode(response.status, body), Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : undefined, problemOf(body));
    }
    if (!response.body || !(response.headers.get('content-type') ?? '').includes('text/event-stream')) throw new ChatHttpError(response.status, 'failed');
    const onId = onEventId && ((raw: string) => {
      const id = Number(raw);
      if (Number.isInteger(id) && id >= 0) onEventId(id);
    });
    for await (const raw of parseSSE(response.body, { idleMs: config.idleMs ?? IDLE_MS, signal, ...(onId ? { onId } : {}) })) {
      const frame = decodeFrame(raw);
      if (frame) yield frame;
    }
  }
  const transport: ChatTransport = {
    open(input) {
      const { text, clientId, context, signal } = input;
      const target = typeof config.streamUrl === 'function' ? config.streamUrl(input) : (config.streamUrl ?? LEGACY_STREAM);
      const url = absolute(target);
      return framesOf(() => call(asking(input) ? `${url}${url.includes('?') ? '&' : '?'}steps=1` : url, {
        method: 'POST',
        headers: headersOf(true),
        body: JSON.stringify(config.buildBody ? config.buildBody(input) : { text, client_id: clientId, ...(context ? { context } : {}), ...(input.attachments?.length ? { attachments: input.attachments.map((file) => ({ id: file.id })) } : {}), ...(input.model ? { model: input.model } : {}) }),
        signal,
      }), signal, input.onEventId);
    },
  };
  const { attachUrl, cancelUrl, statusUrl, dictationUrl } = config;
  if (attachUrl) {
    transport.attach = (input) => {
      const url = new URL(absolute(attachUrl(input)), 'http://relative.invalid');
      url.searchParams.set('after', String(input.after));
      url.searchParams.set('text_offset', String(input.textOffset));
      if (asking(input)) url.searchParams.set('steps', '1');
      const target = url.origin === 'http://relative.invalid' ? `${url.pathname}${url.search}` : url.toString();
      const headers = headersOf(false);
      headers.set('Last-Event-ID', String(input.after));
      headers.set('accept', 'text/event-stream');
      return framesOf(() => call(target, { method: 'GET', headers, signal: input.signal }), input.signal, input.onEventId);
    };
  }
  if (cancelUrl) {
    transport.cancel = async (input) => {
      try {
        await call(absolute(cancelUrl(input)), { method: 'POST', headers: headersOf(true), body: '{}', keepalive: true });
      } catch {
        // Best effort: the connection is already closed, and the stored answer says what happened.
      }
    };
  }
  if (statusUrl) {
    const server = dictationUrl
      ? createServerDictation({
          async post(body, signal) {
            await config.beforeDictation?.();
            const headers = headersOf(false);
            headers.set('accept', 'application/json');
            return call(absolute(dictationUrl), { method: 'POST', headers, body, signal });
          },
          ask: () => void transport.available?.({}),
        })
      : undefined;
    if (server) transport.dictation = server.dictation;
    transport.available = async ({ kind, signal }) => {
      server?.asking();
      try {
        const query = kind ? `?kind=${encodeURIComponent(kind)}` : '';
        const headers = headersOf(false);
        headers.set('accept', 'application/json');
        const response = await call(`${absolute(statusUrl)}${query}`, { method: 'GET', headers, ...(signal ? { signal } : {}) });
        const body = response.ok ? ((await response.json()) as { available?: unknown; dictation?: unknown } | null) : null;
        server?.told(body?.dictation === true);
        return response.status !== 503 && body?.available !== false;
      } catch {
        return true;
      }
    };
  }
  return transport;
}

export { StreamLostError };
