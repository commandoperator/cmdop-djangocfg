/**
 * The one line of a run, as data: what it says while the agent works and once it is done.
 *
 * It claims that a place was read, never that the answer rests on it. "Read" stands only
 * over a place whose text came; one that did not open is always named here, by code, and
 * not left to the model to admit.
 */

import { lineSteps, type Shown } from "./calm";
import { around, stepVerb, type PhraseWords, type StepPhrase } from "./phrase";
import { isLoudFailure, isNotDone, isNotRead, isRead, placeKey, visitedOf } from "./place";
import type { RunStep, RunView } from "./view";
import { findLast } from "../../utils/find-last";

/** `warn`: what the line names has failed. `refused`: a page did not open, which is worth a look and no alarm. */
export type LineTone = "live" | "ok" | "warn" | "refused" | "muted";

export interface RunLine {
  readonly tone: LineTone;
  readonly phrase: StepPhrase;
  /** The named thing still goes on: dots, and the seconds. */
  readonly going?: true;
  /** The step whose icon leads the line; none is the thinking mark. */
  readonly step?: RunStep;
  /** Other places beside the named one ("+2"). */
  readonly more: number;
  /** How long the run took, once it is done. */
  readonly totalMs?: number;
  /** Sites that did not open, beside what was read; hosts, and how many more. */
  readonly notRead?: { readonly names: readonly string[]; readonly more: number };
  /** Failures beside what the phrase names. */
  readonly failed: number;
  /** Tool calls of a stopped run with nothing to name. */
  readonly tools: number;
}

export interface LineWords extends PhraseWords {
  readonly thinking: string;
  readonly stopped: string;
  /** "Worked for 10s". */
  readonly worked: (ms: number) => string;
}

export type PhraseOf = (step: RunStep, part?: boolean) => StepPhrase;

const plain = (text: string): StepPhrase => ({ before: text, after: "", named: false });
const bare = (line: Pick<RunLine, "tone" | "phrase"> & Partial<RunLine>): RunLine => ({ more: 0, failed: 0, tools: 0, ...line });

/** While it works: the step the calm rules chose, or "Thinking". */
export function liveLine(view: RunView, shown: Shown, words: LineWords, phraseOf: PhraseOf): RunLine {
  const { steps } = lineSteps(view);
  const step = steps.find((s) => s.id === shown.stepId);
  if (step === undefined) return bare({ tone: "live", phrase: plain(words.thinking), going: true });
  const { read, isPart } = visitedOf(steps);
  const tone: LineTone = !shown.settled ? "live" : isNotRead(step) ? "refused" : isLoudFailure(step) ? "warn" : "live";
  // Beside "Not read: shop.example" a "+2" would count two more that were not read; a search counts nothing.
  const counts = tone === "live" && stepVerb(step) !== "search";
  const more = counts ? read.filter((s) => placeKey(s) !== placeKey(step)).length : 0;
  return bare({ tone, phrase: phraseOf(shown.settled ? step : asRunning(step), isPart(step)), step, ...(shown.settled ? {} : { going: true }), more });
}

/** The line may keep a phrase a moment longer than the step lasts: it then still says "Reading". */
const asRunning = (step: RunStep): RunStep => ({ ...step, status: "running", meta: { ...step.meta, status: "running", errorCode: undefined } });

const MAX_NAMES = 2;

/** Once the words begin, and after a reload. */
export function foldedLine(view: RunView, words: LineWords, phraseOf: PhraseOf): RunLine {
  const { steps } = lineSteps(view);
  const { read, notRead, isPart } = visitedOf(steps);
  const failed = steps.filter(isLoudFailure).length;
  const tail = { failed, ...(view.totalMs === undefined ? {} : { totalMs: view.totalMs }) };
  const names = notRead.flatMap((s) => s.meta.place?.name ?? []);
  const beside = notRead.length === 0 ? {} : { notRead: { names: names.slice(0, MAX_NAMES), more: notRead.length - Math.min(names.length, MAX_NAMES) } };

  if (view.status === "cancelled") {
    const at = steps.find((s) => s.meta.place?.name !== undefined && (s.status === "cancelled" || isRead(s)));
    const site = at?.meta.place?.kind === "site" ? { site: true as const } : {};
    const phrase = at === undefined ? plain(words.stopped) : around(`${words.stopped} · {{object}}`, at.meta.place?.name, site);
    return bare({ tone: "muted", phrase, ...(at === undefined ? { tools: view.counts.tools } : { step: at }), ...beside });
  }

  // A change that did not happen is the first thing to know of the turn: a letter believed sent is worse than an unread page.
  const undone = findLast(steps, isNotDone);
  if (undone !== undefined) return bare({ tone: "warn", phrase: phraseOf(undone), step: undone, ...tail, failed: failed - 1, ...beside });

  const changes = steps.filter((s) => s.status === "ok" && s.meta.place !== undefined && (stepVerb(s) === "write" || stepVerb(s) === "prepare"));
  const lead = changes.at(-1) ?? read.find((s) => s.meta.place?.name !== undefined) ?? read[0];
  if (lead !== undefined) {
    const others = new Set([...changes, ...read].map(placeKey));
    return bare({ tone: "ok", phrase: phraseOf(lead, isPart(lead)), step: lead, more: others.size - 1, ...tail, ...beside });
  }
  const search = findLast(steps, (s) => s.status === "ok" && s.meta.place !== undefined && stepVerb(s) === "search");
  if (search !== undefined) return bare({ tone: "ok", phrase: phraseOf(search), step: search, ...tail, ...beside });
  const refused = notRead[0];
  if (refused !== undefined) return bare({ tone: "refused", phrase: phraseOf(refused), step: refused, more: notRead.length - 1, ...tail });
  const thought = steps.length > 0 && steps.every((s) => s.kind === "reasoning");
  if (thought) return bare({ tone: "ok", phrase: plain(words.verb.think.done), step: steps[0] as RunStep, ...tail });
  // Nothing says where it went: how long it worked is all there is to say, and it is said in the sentence.
  const { totalMs, ...rest } = tail;
  return bare({ tone: failed > 0 ? "warn" : "ok", phrase: plain(totalMs === undefined ? words.done : words.worked(totalMs)), ...rest });
}
