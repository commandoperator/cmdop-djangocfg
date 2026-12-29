import type { StoredConversation } from '../../wire/stored';
import { statusOf, ThreadNotFoundError } from '../../wire/transport';
import { restoreSession, type SessionStorage, type ThreadApi } from '../threads/sessions';
import { wait } from './reconcile';

const LOAD_RETRY_MS: readonly number[] = [1000, 3000];

/** Read, and read again after a failure that may pass. A refusal (4xx) gets the same answer again, so it is not asked twice. */
async function patiently<T>(read: () => Promise<T>, delays: readonly number[], signal: AbortSignal): Promise<T> {
  for (let tried = 0; ; tried += 1) {
    try {
      return await read();
    } catch (error) {
      signal.throwIfAborted();
      const status = statusOf(error) ?? 0;
      const delay = delays[tried];
      if (delay === undefined || (status >= 400 && status < 500)) throw error;
      await wait(delay, signal);
      signal.throwIfAborted();
    }
  }
}

interface Opening {
  api: ThreadApi;
  storage?: SessionStorage;
  signal: AbortSignal;
  /** The session on the screen, when this is a reload. */
  shown: string | null;
  forget: () => void;
  delays?: readonly number[];
}

/** The conversation to show: the one on the screen, else what `restoreSession` finds. One that is gone gives way to the newest. Rejects only when it cannot be read. */
export function readOnOpening({ api, storage, signal, shown, forget, delays = LOAD_RETRY_MS }: Opening): Promise<StoredConversation> {
  const restore = () => restoreSession({ api, storage, signal });
  const read = () =>
    shown
      ? api.load(shown, signal).catch((error: unknown) => {
          signal.throwIfAborted();
          if (!(error instanceof ThreadNotFoundError)) throw error;
          forget();
          return restore();
        })
      : restore();
  return patiently(read, delays, signal);
}

/** Calls `say` when the server knows that the chat cannot answer just now. Anything unclear is no reason to say it. */
export function whenClosed(api: ThreadApi, signal: AbortSignal, say: () => void): void {
  api.available?.(signal).then((can) => { if (!can && !signal.aborted) say(); }, () => undefined);
}
