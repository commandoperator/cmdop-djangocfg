import type { DictationAnswer, DictationRecording, DictationRefusal, ServerDictation } from '../../chat/core';

/** What the transport brings: how to post a form to the mount, and how to ask `status/`. */
interface DictationWire {
  /** Rejects when there is no answer at all. */
  post: (body: FormData, signal: AbortSignal) => Promise<Response>;
  /** Asks `status/`; its answer comes back through `told`. */
  ask: () => void;
}

/** Past this the upload counts as lost, and the person gets Retry. */
const PATIENCE_MS = 60_000;

const NAMED: readonly string[] = ['no_speech', 'too_long', 'too_large', 'unreadable', 'rate_limited', 'unavailable'] satisfies DictationRefusal[];
const BY_STATUS: Readonly<Record<number, DictationRefusal>> = { 404: 'absent', 413: 'too_large', 415: 'unreadable', 429: 'rate_limited', 503: 'unavailable' };

async function refusalOf(response: Response): Promise<DictationAnswer> {
  const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
  const code = body?.code;
  const why = typeof code === 'string' && NAMED.includes(code) ? (code as DictationRefusal) : (BY_STATUS[response.status] ?? 'failed');
  const wait = Number(response.headers.get('retry-after'));
  return { ok: false, why, ...(Number.isFinite(wait) && wait > 0 ? { retryAfter: Math.ceil(wait) } : {}) };
}

/** The file's name only tells the server's form parser that this is a file; the type says what it is. */
function formOf({ audio, language }: DictationRecording): FormData {
  const form = new FormData();
  form.append('audio', audio, `dictation.${audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm'}`);
  if (language) form.append('language', language);
  return form;
}

/**
 * `POST <mount>/dictation/`. `told` is what `status/` said about it. A server that answers 404 or 503 is not offered any more
 * until `status/` or a success says otherwise.
 */
export function createServerDictation({ post, ask }: DictationWire): { dictation: ServerDictation; asking: () => void; told: (offered: boolean) => void } {
  let offered = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const told = (now: boolean) => {
    if (now === offered) return;
    offered = now;
    listeners.forEach((listener) => listener());
  };
  return {
    told,
    asking: () => { asked = true; },
    dictation: {
      offered: () => offered,
      subscribe(listener) {
        listeners.add(listener);
        // The session asks `status/` when it opens. A host with a `ThreadApi` of its own may not.
        if (!asked) ask();
        return () => listeners.delete(listener);
      },
      async write(recording) {
        try {
          const response = await post(formOf(recording), AbortSignal.any([recording.signal, AbortSignal.timeout(PATIENCE_MS)]));
          if (!response.ok) {
            const refusal = await refusalOf(response);
            if (!refusal.ok && (refusal.why === 'absent' || refusal.why === 'unavailable')) told(false);
            return refusal;
          }
          const body = (await response.json()) as { text?: unknown; language?: unknown; sure?: unknown } | null;
          if (typeof body?.text !== 'string') return { ok: false, why: 'failed' };
          told(true);
          const text = body.text.trim();
          if (!text) return { ok: false, why: 'no_speech' };
          return { ok: true, text, language: typeof body.language === 'string' && body.language ? body.language.toLowerCase() : null, sure: body.sure === true };
        } catch {
          return { ok: false, why: 'network' };
        }
      },
    },
  };
}
