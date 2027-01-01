import { asksForSteps, attachServerDictation, isStoppedByUser, type ChatAdapter, type ChatMessage, type SendRequest, type StreamChunk } from '../../../chat/core';

import { stepPart } from '../../wire/trace';
import { NOT_DONE_KIND } from '../../../chat/core/conversation/not-done';
import type { ChatContext, Frame, Phase, StreamErrorCode } from '../../wire/frames';
import { StreamLostError } from '../../wire/parse-sse';
import { ChatHttpError, ChatNetworkError, type ChatTransport, type SendInput } from '../../wire/transport';
import type { SitePage } from '../../../chat/core/links';
import { CLIENT_KEY, PAGE_KEY, refusesKey, withClient, withPage, type ClientContext, type PageOption } from './page';

export interface AdapterDeps {
  askTarget?: string;
  transport: ChatTransport;
  /** The session this message goes to: the current one, or a new one created now (the first send of a user who has none). A rejection ends the turn as a failed message. Absent: no session (an anonymous host). */
  threadFor?: (signal: AbortSignal) => Promise<string>;
  /** Captured once per turn; disposing this owner stops work without reviving it on effect replay. */
  getLifetimeSignal?: () => AbortSignal;
  /** Scope of this turn, read at send time (the host's own context). */
  getContext: () => ChatContext | undefined;
  /** Whether and how the page the user has open goes with each turn as `context._page` (default: sent). Read at send time. */
  pageOption?: () => PageOption | undefined;
  /** The pages the model may link to, sent in `_page.pages`. */
  sitePages?: () => readonly SitePage[] | undefined;
  /** The hidden client context (`context._client`): currency, destination, language. Absent: none is sent. Read at send time. */
  clientContext?: () => (() => ClientContext | undefined) | undefined;
  /** An older server refused a reserved context key (`_page`, `_client`); it is not sent again by this adapter. */
  onRefused?: (key: string) => void;
  /** Ephemeral progress for the live label above the composer; `null` when the run ends. Never enters the transcript. */
  onStatus: (phase: Phase | null) => void;
  /** A refusal before any frame (401, 409, 422, 429, 503): the host reacts (invitation, countdown, hide the entry point). */
  onRejected?: (error: ChatHttpError) => void;
  /** It cannot answer for now, and the same question would get the same refusal (a spent day, a pause): a 503, or an error that is not retryable. */
  onUnavailable?: () => void;
  /** The `kind`s the host draws. A live `ui_payload` of another kind is dropped and reported to `onUnknownPayload`. Absent: every kind is forwarded. */
  payloadKinds?: readonly string[];
  onUnknownPayload?: (kind: string) => void;
  /** The stream ended without a terminal frame: the host reconciles from the server. */
  onInterrupted?: () => void;
  /** A turn is in flight (true at the send, false when its stream ends): the host holds session switching meanwhile. */
  onActive?: (active: boolean) => void;
  /** A network-level failure, for the connectivity monitor. */
  onNetworkFailure?: () => void;
  /** One plain sentence per outcome (the catalogue). */
  messages: {
    rejected: (error: ChatHttpError) => string;
    /** `retryable: false`: the same question gets the same refusal now (the day's budget is spent), so do not say "try again". */
    streamError: (code: StreamErrorCode, serverMessage: string, retryable: boolean) => string;
    failed: string;
  };
  newId?: () => string;
  /** Token coalescing window; `0` forwards every delta at once (tests). About 30 fps by default. */
  coalesceMs?: number;
  /** Waits before each reconnect of a lost stream (`transport.attach`); then the host reconciles. Default 1 s, 2 s, 4 s; `[]` never resumes. */
  resumeDelaysMs?: readonly number[];
}

const RESUME_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted || ms <= 0) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });

export const defaultId = () => globalThis.crypto.randomUUID();

/**
 * The wire to the widget. Maps one run's frames to chunks (`run` opens the assistant message, `text_delta` grows its text, the optional `reasoning_delta` / `reasoning_end` frames drive the widget's own Reasoning part, `ui_payload` adds a card part after the text
 * it follows, `done` finishes, `error` fails keeping the partial text); a stream that ends without a terminal frame is `interrupted`, and the host reconciles from the server.
 * Everything a run needs travels inside its own ordered chunk stream: no shared buffer between runs.
 */
const fallbackLogged = new Set<string>();

export function createStreamAdapter(deps: AdapterDeps): ChatAdapter {
  // An older server refuses `_page` or `_client` before storing anything. Stop sending that key for this session (not
  // forever: a new session after the server is updated sends it again) and say so once per page load.
  const refused = new Set<string>();
  const turnContext = () => {
    let context = deps.getContext();
    if (!refused.has(PAGE_KEY)) context = withPage(context, deps.pageOption?.(), deps.sitePages?.(), deps.askTarget);
    if (!refused.has(CLIENT_KEY)) context = withClient(context, deps.clientContext?.());
    return context;
  };
  async function* openTurn(request: Omit<SendInput, 'context'>): AsyncGenerator<Frame> {
    for (;;) {
      const context = turnContext();
      try {
        yield* deps.transport.open({ ...request, context });
        return;
      } catch (error) {
        const key = [PAGE_KEY, CLIENT_KEY].find((k) => context && k in context && refusesKey(error, k));
        if (key === undefined) throw error;
        refused.add(key);
        deps.onRefused?.(key);
        if (!fallbackLogged.has(key)) {
          fallbackLogged.add(key);
          console.info(`[widget-chat] the chat server does not accept ${key}; sending turns without it`);
        }
      }
    }
  }
  const newId = deps.newId ?? defaultId;
  const coalesceMs = deps.coalesceMs ?? 33;
  const resumeDelays = deps.resumeDelaysMs ?? RESUME_DELAYS_MS;
  /** The last attempt that never reached `run`: resending the same text reuses its `client_id` (nothing ran, so the resend is idempotent). */
  let unsent: { text: string; clientId: string } | null = null;
  let lastLifetime: AbortSignal | undefined;

  type Outgoing = Pick<SendRequest, 'text' | 'attachments' | 'model'>;

  /** One run as chunks: a prompt just sent (`turn`), or the rest of an answer that was stored unfinished (`stored`). */
  const runOf = (parentSignal: AbortSignal, turn: Outgoing | null, stored: ChatMessage | null): ReadableStream<StreamChunk> => {
    const lifetime = deps.getLifetimeSignal?.();
    const cancellation = new AbortController();
    const signal = AbortSignal.any([parentSignal, cancellation.signal, ...(lifetime ? [lifetime] : [])]);
    signal.throwIfAborted();
    if (lifetime !== lastLifetime) {
      unsent = null;
      lastLifetime = lifetime;
    }
    const clientId = turn && unsent?.text === turn.text ? unsent.clientId : newId();
    if (turn) unsent = { text: turn.text, clientId };
    const asked = asksForSteps(adapter) ? { steps: true } : {};
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };

    return new ReadableStream<StreamChunk>({
      async start(controller) {
        // The text goes on in its last piece (`fromStored` cuts it where the cards stood).
        const texts = (stored?.parts ?? []).filter((part) => part.type === 'text');
        let messageId = stored?.id ?? '';
        let textPart: string | null = texts.at(-1)?.id ?? null;
        /** The open reasoning part (optional `reasoning_delta` frames); sealed by `reasoning_end` or by the next part. */
        let thoughtPart: string | null = null;
        let parts = 0;
        /** A follow gets every stored part again: a known one is redrawn in place, by the ids `fromStored` gave, and breaks no text. */
        const known = new Set(stored?.parts.map((part) => part.id));
        let cards = 0;
        const freshId = (kind: 't' | 'r') => `${messageId}:${stored ? 'f' : ''}${kind}${parts++}`;
        /** Step ids already drawn: a step is sent twice (running, then settled) and the second frame updates the same part. */
        const steps = new Set<string>();
        let pending = '';
        /** The part `pending` belongs to, with the chunk that carries it. */
        let pendingKind: 'text-delta' | 'reasoning-delta' = 'text-delta';
        let terminal = false;
        /** Where a reconnect resumes: the last run position seen (SSE `id:`) and the answer text held (UTF-16 units). */
        let lastEventId = 0;
        let textHeld = texts.reduce((sum, part) => sum + part.text.length, 0);
        let threadId: string | undefined;
        const onEventId = (id: number) => {
          if (id > lastEventId) lastEventId = id;
        };
        // Stop pressed: ask the server to stop the answer too, so it is stored as cancelled instead of finished unseen.
        // Leaving the room or unmounting carries no such reason: the answer may finish and is there on return.
        const onStop = () => {
          if (!isStoppedByUser(parentSignal.reason) || !messageId || messageId.startsWith('local-') || !threadId) return;
          void deps.transport.cancel?.({ threadId, messageId });
        };
        parentSignal.addEventListener('abort', onStop, { once: true });
        deps.onActive?.(true);
        signal.addEventListener('abort', clearTimer, { once: true });
        const enqueue = (chunk: StreamChunk) => {
          if (!cancelled && !signal.aborted) controller.enqueue(chunk);
        };

        const open = (id: string) => {
          messageId = id;
          enqueue({ type: 'message-start', messageId: id, createdAt: Date.now() });
        };
        const flush = () => {
          clearTimer();
          const target = pendingKind === 'text-delta' ? textPart : thoughtPart;
          if (pending && target) enqueue({ type: pendingKind, partId: target, delta: pending });
          pending = '';
        };
        const queue = (kind: 'text-delta' | 'reasoning-delta', delta: string) => {
          if (pending && pendingKind !== kind) flush();
          pendingKind = kind;
          pending += delta;
          if (coalesceMs === 0) flush();
          else timer ??= setTimeout(flush, coalesceMs);
        };
        const endThought = (elapsedMs?: number, tokens?: number) => {
          if (!thoughtPart) return;
          flush();
          enqueue({ type: 'reasoning-end', partId: thoughtPart, ...(elapsedMs === undefined ? {} : { elapsedMs }), ...(tokens === undefined ? {} : { tokens }) });
          thoughtPart = null;
        };
        const fail = (message: string) => {
          endThought();
          flush();
          if (!messageId) open(`local-${clientId}`);
          enqueue({ type: 'error', message });
          terminal = true;
        };
        const handle = (frame: Frame) => {
          switch (frame.type) {
            case 'run':
              unsent = null;
              // A reconnect starts with `run` (resume) for the message already open: nothing new to open.
              if (messageId !== frame.message_id) open(frame.message_id);
              break;
            case 'status':
              deps.onStatus(frame.phase);
              break;
            case 'text_delta':
              if (!messageId) break;
              textHeld += frame.delta.length;
              endThought();
              if (!textPart) {
                textPart = freshId('t');
                enqueue({ type: 'text-start', partId: textPart });
              }
              queue('text-delta', frame.delta);
              break;
            case 'reasoning_delta':
              if (!messageId) break;
              if (!thoughtPart) {
                flush();
                textPart = null;
                thoughtPart = freshId('r');
                enqueue({ type: 'reasoning-start', partId: thoughtPart });
              }
              queue('reasoning-delta', frame.delta);
              break;
            case 'reasoning_end':
              endThought(frame.elapsed_ms ?? undefined, frame.tokens ?? undefined);
              break;
            case 'trace_step': {
              if (!messageId) break;
              const part = stepPart(messageId, frame.step);
              if (!steps.has(frame.step.stepId) && !known.has(part.id)) {
                // A new step ends the open thought and the open text: whatever follows is a new part after it.
                steps.add(frame.step.stepId);
                endThought();
                flush();
                textPart = null;
              }
              enqueue({ type: 'step', part });
              break;
            }
            case 'untrusted_content':
              if (messageId) enqueue({ type: 'untrusted' });
              break;
            case 'ui_payload':
              if (!messageId) break;
              if (deps.payloadKinds && frame.kind !== NOT_DONE_KIND && !deps.payloadKinds.includes(frame.kind)) {
                deps.onUnknownPayload?.(frame.kind);
                break;
              }
              {
                const id = `${messageId}:w${stored ? cards++ : parts++}`;
                if (!known.has(id)) {
                  endThought();
                  flush();
                  textPart = null;
                }
                enqueue({ type: 'data', part: { type: 'data', id, kind: frame.kind, data: frame.data } });
              }
              break;
            case 'done':
              endThought();
              flush();
              enqueue({ type: 'finish' });
              terminal = true;
              break;
            case 'error':
              if (frame.code === 'unavailable' && !frame.retryable) deps.onUnavailable?.();
              fail(deps.messages.streamError(frame.code, frame.message, frame.retryable));
              break;
          }
        };

        /**
         * The stream was lost after the answer began: follow it again from storage, after the last frame seen, a few times.
         * `true` when a closing frame arrived. A follow that ends without one is a cancelled answer; a refusal (404 ...) ends the tries.
         */
        const resume = async (): Promise<boolean> => {
          const attach = deps.transport.attach;
          if (!attach || !threadId || !messageId || messageId.startsWith('local-')) return false;
          for (const delay of stored ? [0, ...resumeDelays] : resumeDelays) {
            await wait(delay, signal);
            if (signal.aborted) return false;
            endThought();
            flush();
            try {
              for await (const frame of attach.call(deps.transport, { threadId, messageId, after: lastEventId, textOffset: textHeld, ...asked, signal, onEventId })) {
                if (signal.aborted) return false;
                handle(frame);
                if (terminal) return true;
              }
              return false;
            } catch (error) {
              if (signal.aborted) return false;
              if (error instanceof StreamLostError) continue;
              if (error instanceof ChatNetworkError) {
                deps.onNetworkFailure?.();
                continue;
              }
              return false;
            }
          }
          return false;
        };

        try {
          threadId = deps.threadFor ? await deps.threadFor(signal) : undefined;
          signal.throwIfAborted();
          if (turn) try {
            const { text, attachments, model } = turn;
            for await (const frame of openTurn({ threadId, text, clientId, ...(attachments.length === 0 ? {} : { attachments }), ...(model === undefined ? {} : { model }), ...asked, signal, onEventId })) {
              if (signal.aborted) break;
              handle(frame);
              if (terminal) break;
            }
          } catch (error) {
            if (!(error instanceof StreamLostError) || signal.aborted || !messageId) throw error;
          }
          if (!terminal && !signal.aborted) await resume();
          if (!terminal) {
            endThought();
            flush();
            if (!signal.aborted) {
              enqueue({ type: 'interrupted' });
              deps.onInterrupted?.();
            }
          }
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof ChatHttpError) {
            deps.onRejected?.(error);
            if (error.code === 'unavailable') deps.onUnavailable?.();
            fail(deps.messages.rejected(error));
          } else if (error instanceof ChatNetworkError) {
            deps.onNetworkFailure?.();
            fail(deps.messages.failed);
          } else if (error instanceof StreamLostError) {
            endThought();
            flush();
            enqueue({ type: 'interrupted' });
            deps.onInterrupted?.();
          } else {
            fail(deps.messages.failed);
          }
        } finally {
          clearTimer();
          signal.removeEventListener('abort', clearTimer);
          parentSignal.removeEventListener('abort', onStop);
          if (!lifetime?.aborted) {
            deps.onStatus(null);
            deps.onActive?.(false);
          }
          if (!cancelled) controller.close();
        }
      },
      cancel() {
        cancelled = true;
        clearTimer();
        cancellation.abort();
      },
    });
  };

  const adapter: ChatAdapter = {
    sendMessage: async (request) => runOf(request.signal, request, null),
    ...(deps.transport.attach ? { followMessage: async ({ message, signal }) => runOf(signal, null, message) } : {}),
  };
  return attachServerDictation(adapter, deps.transport.dictation);
}
