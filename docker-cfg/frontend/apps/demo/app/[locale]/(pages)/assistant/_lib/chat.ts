import type { ChatCallResult, ChatThreadCalls } from '@djangocfg/widget-chat/assistant';

/** The demo's flags: the pages exist only on a stand that turned the server features on. */
export const ASSISTANT_ON = process.env.NEXT_PUBLIC_DEMO_ASSISTANT === 'true';
export const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
/** django-cfg's ready chat app mounts its kit here. */
export const CHAT_MOUNT = '/cfg/chat';

/**
 * The three thread calls the chat kit needs, for django-cfg's ready chat app. A project with a generated client for
 * its own chat mount passes those operations instead; the sample's client does not include the framework's routes.
 */
export function chatCalls(freshToken: () => Promise<string | null>): ChatThreadCalls {
  async function call<T>(path: string, init: RequestInit = {}): Promise<ChatCallResult<T>> {
    const token = await freshToken();
    const response = await fetch(`${API_ORIGIN}${CHAT_MOUNT}/${path}`, {
      ...init,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    const body = await response.json().catch(() => undefined);
    return response.ok ? { data: body as T, response: { status: response.status } } : { error: body, response: { status: response.status } };
  }
  return {
    list: ({ signal }) => call('threads/', { signal }),
    create: ({ body }) => call('threads/', { method: 'POST', body: JSON.stringify(body ?? {}) }),
    retrieve: ({ path, signal }) => call(`threads/${encodeURIComponent(path.thread_id)}/?steps=1`, { signal }),
  };
}
