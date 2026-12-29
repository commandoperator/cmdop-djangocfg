/**
 * Where a step went, and whether its text really came.
 *
 * "Read" is a claim, so it stands only over an `ok` step. A page that did not open is
 * its own outcome: named, never counted as read, and not an alarm (about a quarter of
 * sites refuse a reader).
 */

import type { ChatMessage } from "../conversation/parts";
import { isFailedStatus, stepOf, type RunStep } from "./view";

/** The one code for "nothing was read", whatever the cause. */
export const NOT_OPENED = "not_opened";

const READABLE = new Set(["site", "document", "record"]);

const reads = (step: RunStep): boolean => step.meta.place !== undefined && READABLE.has(step.meta.place.kind) && step.meta.role !== "write" && step.meta.role !== "propose";

export const isRead = (step: RunStep): boolean => reads(step) && step.status === "ok" && step.meta.errorCode !== NOT_OPENED;

export const isNotRead = (step: RunStep): boolean => step.meta.errorCode === NOT_OPENED || (reads(step) && isFailedStatus(step.status));

/** A failure the reader has to see at once: it turns the line red and opens the list. */
export const isLoudFailure = (step: RunStep): boolean => isFailedStatus(step.status) && !isNotRead(step);

/** A change that was tried and did not happen, where its object has a name: the line then names it. */
export const isNotDone = (step: RunStep): boolean =>
  isLoudFailure(step) && step.meta.place?.name !== undefined && (step.meta.place.kind === "letter" || step.meta.role === "write" || step.meta.role === "propose");

/** What was read, and what was not, each place once, in the order it was visited. */
export interface Visited {
  readonly read: readonly RunStep[];
  readonly notRead: readonly RunStep[];
  /** Whether a place was read only in part: the server said so, or another page of it did not open. */
  readonly isPart: (step: RunStep) => boolean;
}

export const placeKey = (step: RunStep): string => `${step.meta.place?.kind ?? ""}:${step.meta.place?.name ?? ""}`;

export function visitedOf(steps: readonly RunStep[]): Visited {
  const read = new Map<string, RunStep>();
  const refused = new Map<string, RunStep>();
  const part = new Set<string>();
  for (const step of steps) {
    const key = placeKey(step);
    if (isRead(step)) {
      if (!read.has(key)) read.set(key, step);
      if (step.meta.place?.partial === true) part.add(key);
    } else if (isNotRead(step) && !refused.has(key)) refused.set(key, step);
  }
  for (const key of refused.keys()) if (read.has(key)) part.add(key);
  return {
    read: [...read.values()],
    notRead: [...refused].filter(([key]) => !read.has(key)).map(([, step]) => step),
    isPart: (step) => part.has(placeKey(step)),
  };
}

/**
 * The sites an answer was written without, when nothing at all was opened for it. The reader
 * asked about a page, the page refused, and the answer sounds as sure as any: this is said
 * by code, because the model may not say it. Empty while the answer is being written, and
 * where something was read (the line above then names what was not).
 */
export function unopenedOf(message: ChatMessage): readonly string[] {
  if (message.role !== "assistant" || message.status.state === "streaming") return [];
  if (!message.parts.some((part) => part.type === "text" && part.text.trim() !== "")) return [];
  const { read, notRead } = visitedOf(message.parts.flatMap((part) => stepOf(part) ?? []));
  if (read.length > 0) return [];
  return notRead.flatMap(({ meta: { place } }) => (place?.kind === "site" && place.name !== undefined ? [place.name] : []));
}
