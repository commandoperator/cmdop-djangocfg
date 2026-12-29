/**
 * Which parts of a message are one run.
 *
 * Adjacent thoughts, tool calls and trace steps form a run; text, a card or an
 * attachment ends it, so the answer is never pulled under a disclosure and the
 * order the turn happened in is kept. The run is a render-only `RunPart`, drawn by
 * the renderer a host registers under `run`.
 */

import type { MessagePart, RunPart } from "../conversation/parts";
import { stepOf } from "./view";
import { isVisiblePart } from "./view";

export type RunItem =
  | { readonly kind: "part"; readonly part: MessagePart }
  | { readonly kind: "run"; readonly part: RunPart };

const cache = new WeakMap<MessagePart, RunPart>();

const same = (a: readonly MessagePart[], b: readonly MessagePart[]): boolean => a.length === b.length && a.every((part, i) => part === b[i]);

/**
 * One `RunPart` per segment, reused while the segment's parts are the same objects.
 * The reducer keeps an unchanged part's identity, so a delta landing in the answer's
 * text does not re-render a settled run above it.
 */
function runOf(parts: readonly MessagePart[]): RunPart {
  const first = parts[0] as MessagePart;
  const known = cache.get(first);
  if (known !== undefined && same(known.parts, parts)) return known;
  const run: RunPart = { type: "run", id: `run:${first.id}`, parts };
  cache.set(first, run);
  return run;
}

/**
 * A stretch of bookkeeping alone is no run: it would open an empty block. The usage line
 * that closes a turn comes after the text, so it goes to the run before it.
 */
export function planRuns(parts: readonly MessagePart[]): RunItem[] {
  const out: (MessagePart | MessagePart[])[] = [];
  let last: MessagePart[] | undefined;
  let open: MessagePart[] = [];
  const close = (): void => {
    if (open.some(isVisiblePart)) {
      last = open;
      out.push(open);
    } else last?.push(...open.filter((part) => stepOf(part)?.kind === "usage"));
    open = [];
  };
  for (const part of parts) {
    if (stepOf(part) !== null) open.push(part);
    // A text that has no words yet draws nothing, so it parts nothing.
    else if (isVisiblePart(part)) {
      close();
      out.push(part);
    }
  }
  close();
  return out.map((item) => (Array.isArray(item) ? { kind: "run", part: runOf(item) } : { kind: "part", part: item }));
}
