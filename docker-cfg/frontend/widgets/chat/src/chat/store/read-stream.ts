import type { StreamChunk } from "../core/conversation/chunks";
import { ABORTED, aborted } from "./send-request";

/**
 * Read a turn to its end or to its abort.
 *
 * Races each read against the abort signal rather than checking it between
 * reads. A transport that ignores the signal parks in `read()` forever, and a
 * between-reads check never runs again — so Stop would look dead precisely on
 * the stalled turn it exists for.
 */
export async function readStream(stream: ReadableStream<StreamChunk>, signal: AbortSignal, onChunk: (chunk: StreamChunk) => void): Promise<void> {
  const reader = stream.getReader();
  for (;;) {
    const next = await Promise.race([reader.read(), aborted(signal)]);
    if (next === ABORTED) {
      void reader.cancel().catch(() => undefined);
      return;
    }
    if (next.done) return;
    onChunk(next.value);
  }
}
