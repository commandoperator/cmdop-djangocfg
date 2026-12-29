import type { StoredConversation, StoredThread } from '../../wire/stored';
import { ChatHttpError, createTransport, ThreadNotFoundError, type ChatTransport, type SendInput } from '../../wire/transport';
import { storedMessageOf, storedThreadOf, type ChatThreadDetailShape, type ChatThreadShape } from './kit';
import type { ThreadApi } from './sessions';

/**
 * An anonymous visitor of a public chat (django-cfg `ChatConfig(audience="public")`): a server-signed token kept for this tab only
 * (`sessionStorage`), sent as `X-Visitor-Token`, and the id of the conversation open in the widget (the one a claim moves after sign-in).
 * Never `localStorage`: a visitor's chat ends with the tab, and the token is never shared across tabs or accounts.
 */
export interface VisitorStore {
  token: () => string | null;
  setToken: (token: string | null) => void;
  thread: () => string | null;
  setThread: (id: string | null) => void;
  /** Forget both: after a claim, or when the token stopped working. */
  clear: () => void;
}

type Backing = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A `VisitorStore` over `sessionStorage` (or `backing` in tests). Never throws: private mode or SSR just keep nothing. */
export function createVisitorStore(key = 'djangocfg.chat.visitor', backing?: Backing): VisitorStore {
  const store = (): Backing | null => backing ?? (typeof sessionStorage === 'undefined' ? null : sessionStorage);
  const read = (name: string) => {
    try {
      return store()?.getItem(`${key}.${name}`) ?? null;
    } catch {
      return null;
    }
  };
  const write = (name: string, value: string | null) => {
    try {
      if (value) store()?.setItem(`${key}.${name}`, value);
      else store()?.removeItem(`${key}.${name}`);
    } catch {
      // remembering is a convenience
    }
  };
  return {
    token: () => read('token'),
    setToken: (token) => write('token', token),
    thread: () => read('thread'),
    setThread: (id) => write('thread', id),
    clear: () => {
      write('token', null);
      write('thread', null);
    },
  };
}

export interface VisitorConfig {
  /** API origin, no trailing slash. */
  baseUrl: string;
  /** Where the chat is mounted, e.g. `/cfg/chat` (no trailing slash). */
  mount: string;
  store: VisitorStore;
  /** The kind "New chat" asks for; absent: the server's first public kind. */
  kind?: string;
  /** `false` when the kit was mounted with `trailing_slash=False`. Default `true`. */
  trailingSlash?: boolean;
  /** Context sent on "New chat" (the page locale ...). */
  getCreateContext?: () => Record<string, unknown> | undefined;
  /** Context headers (`accept-language`, timezone); no bearer is ever sent in visitor mode. */
  contextHeaders?: () => Record<string, string>;
  fetch?: typeof fetch;
}

const HEADER = 'X-Visitor-Token';

async function problem(response: Response): Promise<ChatHttpError> {
  const body: { code?: unknown } | null = await response.json().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code : response.status === 401 ? 'unauthorized' : response.status === 429 ? 'rate_limited' : 'failed';
  const wait = Number(response.headers.get('retry-after'));
  return new ChatHttpError(response.status, code as ChatHttpError['code'], Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : undefined);
}

/**
 * The token of this tab, asking the server for one when there is none (`POST <mount>/visitor/`; the HttpOnly cookie lets a reload get the same
 * one back). Rejects with the `ChatHttpError` of a refusal (429 when the address already took its tokens this hour).
 */
export async function ensureVisitorToken(config: VisitorConfig): Promise<string> {
  const { store, baseUrl, mount, trailingSlash = true } = config;
  const kept = store.token();
  if (kept) return kept;
  const call = config.fetch ?? fetch;
  const response = await call(`${baseUrl}${mount}/visitor${trailingSlash ? '/' : ''}`, { method: 'POST', credentials: 'include', headers: { ...(config.contextHeaders?.() ?? {}) } });
  if (!response.ok) throw await problem(response);
  const { token } = (await response.json()) as { token: string };
  store.setToken(token);
  return token;
}

/**
 * The visitor's connection: the stream and a `ThreadApi` that lists nothing (a visitor has no list), creates a conversation with the token, and
 * loads only the one open in this tab. A token the server no longer accepts (expired, claimed) reads as no conversation: the widget starts empty.
 */
export function createVisitorChatTransport(config: VisitorConfig): { transport: ChatTransport; api: ThreadApi } {
  const { baseUrl, mount, store, kind, trailingSlash = true, getCreateContext } = config;
  const tail = trailingSlash ? '/' : '';
  const call = config.fetch ?? fetch;
  const headers = (token: string) => ({ 'content-type': 'application/json', ...(config.contextHeaders?.() ?? {}), [HEADER]: token });
  const transport = createTransport({
    baseUrl,
    streamUrl: ({ threadId }: SendInput) => `${mount}/threads/${encodeURIComponent(threadId ?? '')}/messages${tail}`,
    visitorToken: store.token,
    statusUrl: `${mount}/status${tail}`,
    dictationUrl: `${mount}/dictation${tail}`,
    beforeDictation: () => ensureVisitorToken(config),
    contextHeaders: config.contextHeaders,
    streamFetch: (input, init) => call(input, { ...init, credentials: 'omit' }),
  });
  const api: ThreadApi = {
    available: (signal) => transport.available?.({ kind, signal }) ?? Promise.resolve(true),
    async list(): Promise<StoredThread[]> {
      return [];
    },
    async create() {
      const token = await ensureVisitorToken(config);
      const context = getCreateContext?.();
      const body = { ...(kind ? { kind } : {}), ...(context ? { context } : {}) };
      const response = await call(`${baseUrl}${mount}/threads${tail}`, { method: 'POST', credentials: 'omit', headers: headers(token), body: JSON.stringify(body) });
      if (!response.ok) throw await problem(response);
      const thread = (await response.json()) as ChatThreadShape;
      store.setThread(thread.id);
      return storedThreadOf(thread);
    },
    async load(id, signal): Promise<StoredConversation> {
      const token = store.token();
      if (!token || id !== store.thread()) throw new ThreadNotFoundError();
      const response = await call(`${baseUrl}${mount}/threads/${encodeURIComponent(id)}${tail}?steps=1`, { credentials: 'omit', headers: headers(token), signal });
      if (response.status === 404) {
        store.setThread(null);
        throw new ThreadNotFoundError();
      }
      if (!response.ok) throw new Error('chat thread');
      const detail = (await response.json()) as ChatThreadDetailShape;
      return { id: detail.id, messages: detail.messages.map(storedMessageOf) };
    },
  };
  return { transport, api };
}

/** The session storage of a visitor: the open conversation, so `useSession({ storage })` restores it after a reload in the same tab. */
export function visitorSessionStorage(store: VisitorStore) {
  return { read: store.thread, write: store.setThread };
}

export interface ClaimConfig extends Pick<VisitorConfig, 'baseUrl' | 'mount' | 'store' | 'trailingSlash' | 'fetch'> {
  /** The signed-in user's bearer: `auth.freshToken`, which renews one that has run out. */
  getToken: () => string | null | undefined | Promise<string | null | undefined>;
}

/**
 * Right after sign-in, in the tab that chatted anonymously: move the open conversation to the account (`POST <mount>/threads/<id>/claim/`, the
 * bearer and the visitor token together). Once: the visitor store is cleared whatever the answer. Resolves the claimed thread id, or `null` (nothing
 * to claim, or the server refused: the widget then starts a new chat without an error).
 */
export async function claimVisitorThread(config: ClaimConfig): Promise<string | null> {
  const { store, baseUrl, mount, trailingSlash = true } = config;
  const token = store.token();
  const thread = store.thread();
  // A renewal that could not reach the API leaves the conversation here for the next load.
  const bearer = await Promise.resolve().then(config.getToken).catch(() => null);
  if (!token || !thread || !bearer) {
    if (bearer) store.clear();
    return null;
  }
  const call = config.fetch ?? fetch;
  try {
    const response = await call(`${baseUrl}${mount}/threads/${encodeURIComponent(thread)}/claim${trailingSlash ? '/' : ''}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${bearer}`, [HEADER]: token },
    });
    return response.ok ? ((await response.json()) as { id: string }).id : null;
  } catch {
    return null;
  } finally {
    store.clear();
  }
}
