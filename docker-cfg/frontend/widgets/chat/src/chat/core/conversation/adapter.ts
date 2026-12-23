/**
 * The backend contract. ONE required method.
 *
 * Everything optional an adapter might do — mentions, retry — is a
 * separate capability object, not a field here. That split is what keeps the
 * root component at seven props: a capability that is absent is a feature that
 * is off, expressed once, instead of a boolean plus its four companion props.
 *
 * A `ReadableStream` rather than a callback bag because backpressure and
 * cancellation come with it: `AbortSignal` stops the stream and the reducer
 * needs no "am I still the current turn?" bookkeeping.
 */

import type { Attachment } from "../compose/attachments";
import type { Recipient } from "../room/recipient";
import type { StreamChunk } from "./chunks";
import type { ChatMessage } from "./parts";

export interface SendRequest {
  /** The full outbound text, tool markers already appended. */
  readonly text: string;
  /** Prior turns, oldest first. The adapter decides how much it forwards. */
  readonly history: readonly ChatMessage[];
  /** The message this turn answers, or absent. Opaque — the adapter forwards it. */
  readonly replyTo?: string;
  /** Who the turn is for. `all` for a draft that chose no one. */
  readonly recipient: Recipient;
  /** The seats the text names with `@`, for highlights and badges (never for who may read it). */
  readonly mentions: readonly string[];
  /**
   * The id of the optimistic message this turn put in the transcript.
   *
   * A host whose server dedupes on a sender-made id (the room's `client_id`) sends this, and reuses it on a retry,
   * so one line can never be posted twice.
   */
  readonly messageId: string;
  /** Files attached to this turn, already stored. Empty when none. How the model sees them is the adapter's call. */
  readonly attachments: readonly Attachment[];
  /** The model id chosen in the composer (`capabilities.models`), when the host offers a choice. */
  readonly model?: string;
  readonly signal: AbortSignal;
}

/*
 * The reason a turn's `signal` carries when the user stopped it on purpose: the Stop button, or a queued prompt sent now in its place.
 * An adapter may then ask its server to stop the run too. Other aborts (leaving the room, the chat unmounting) carry no such reason:
 * the server may finish the answer, and it is there when the user comes back.
 */
const STOP_MARK = Symbol.for("djangocfg.chat.stopped-by-user");

/** The abort reason for a user's stop: an `AbortError` like any other abort, marked so `isStoppedByUser` can tell it apart (across package copies too). */
export function stoppedByUser(): DOMException {
  const reason = new DOMException("The user stopped this answer.", "AbortError");
  Object.defineProperty(reason, STOP_MARK, { value: true });
  return reason;
}

/** Whether a turn's abort reason is a user's stop (see `stoppedByUser`). */
export function isStoppedByUser(reason: unknown): boolean {
  return typeof reason === "object" && reason !== null && (reason as Record<symbol, unknown>)[STOP_MARK] === true;
}

/** An answer the server is still writing, found in a loaded transcript. */
export interface FollowRequest {
  /** As stored so far. The chunks continue THIS message: no `message-start`, a known part id is the same part. */
  readonly message: ChatMessage;
  readonly signal: AbortSignal;
}

export interface ChatAdapter {
  sendMessage(request: SendRequest): Promise<ReadableStream<StreamChunk>>;
  /** Go on with an answer after a reload. Present ⇒ a transcript loaded with a last message in `streaming` is followed to its end. */
  followMessage?(request: FollowRequest): Promise<ReadableStream<StreamChunk>>;
}
