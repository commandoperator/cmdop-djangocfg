import { ChatHttpError, ChatNetworkError } from '../../wire/transport';
import { defaultId, type AdapterDeps } from './adapter';

/**
 * A hidden "system feedback" turn: posts empty text with `context.feedback = {message_id, payload}` and drains the run. No user bubble is added and nothing
 * enters the live transcript (the answer is stored on the server; the host reseeds from it). Resolves when the run ends; a refusal before any frame
 * (409 `already_given`, 409 `busy`, 429 ...) reaches `onRejected` and is thrown as the `ChatHttpError`, so the caller can branch on `error.code`.
 */
export async function sendFeedbackTurn(
  deps: Pick<AdapterDeps, 'transport' | 'threadFor' | 'getContext' | 'onStatus' | 'onRejected' | 'onActive' | 'onNetworkFailure' | 'newId' | 'getLifetimeSignal'>,
  messageId: string,
  payload: unknown,
  parentSignal: AbortSignal,
): Promise<void> {
  const lifetime = deps.getLifetimeSignal?.();
  const signal = lifetime ? AbortSignal.any([parentSignal, lifetime]) : parentSignal;
  signal.throwIfAborted();
  const clientId = (deps.newId ?? defaultId)();
  deps.onActive?.(true);
  try {
    const threadId = deps.threadFor ? await deps.threadFor(signal) : undefined;
    signal.throwIfAborted();
    const context = { ...deps.getContext(), feedback: { message_id: messageId, payload } };
    for await (const frame of deps.transport.open({ threadId, text: '', clientId, context, signal })) {
      if (signal.aborted) break;
      if (frame.type === 'status') deps.onStatus(frame.phase);
      if (frame.type === 'done' || frame.type === 'error') break;
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof ChatHttpError) deps.onRejected?.(error);
    else if (error instanceof ChatNetworkError) deps.onNetworkFailure?.();
    throw error;
  } finally {
    if (!lifetime?.aborted) {
      deps.onStatus(null);
      deps.onActive?.(false);
    }
  }
}
