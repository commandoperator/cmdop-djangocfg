import type { ChatAdapter } from "../conversation/adapter";
import { sharedSlot } from "../conversation/shared-state";

/** Why a recording was not written down. `absent`: the server has no dictation; `network`: no answer at all. */
export type DictationRefusal = "no_speech" | "too_long" | "too_large" | "unreadable" | "rate_limited" | "unavailable" | "absent" | "network" | "failed";

/** A union, not an exception: `./core` may be loaded twice in a page (see `sharedSlot`), and `instanceof` fails across copies. */
export type DictationAnswer =
  /** `language`: ISO 639-1. `sure: false`: use the text and do not keep the language. */
  | { readonly ok: true; readonly text: string; readonly language: string | null; readonly sure: boolean }
  /** `retryAfter`: seconds. */
  | { readonly ok: false; readonly why: DictationRefusal; readonly retryAfter?: number };

export interface DictationRecording {
  readonly audio: Blob;
  /** ISO 639-1: write it down in this language. */
  readonly language?: string;
  readonly signal: AbortSignal;
}

/** The server's half of dictation: a recording in, its text and its language out. The transport brings it. */
export interface ServerDictation {
  /** What the server last said (`status/`, or the last refusal). `false` until it has said yes. */
  offered(): boolean;
  subscribe(listener: () => void): () => void;
  /** Never rejects. */
  write(recording: DictationRecording): Promise<DictationAnswer>;
}

const dictations = sharedSlot("server-dictations", () => new WeakMap<ChatAdapter, ServerDictation>());

/** Ties the transport's dictation to the adapter over it (`createStreamAdapter` does this), so `AssistantChat` finds it with no host code. */
export function attachServerDictation<A extends ChatAdapter>(adapter: A, dictation: ServerDictation | undefined): A {
  if (dictation) dictations.set(adapter, dictation);
  return adapter;
}

export function serverDictationOf(adapter: ChatAdapter): ServerDictation | undefined {
  return dictations.get(adapter);
}
