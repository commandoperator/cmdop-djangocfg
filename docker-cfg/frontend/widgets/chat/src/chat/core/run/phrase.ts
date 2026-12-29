/**
 * A step as a short sentence: "Read example.com", "Searched", "Thinking…".
 *
 * Headless. The words come from the host's map, then from where the step went (a verb of
 * the reader's language around the place's name), then the tool author's own `label` (one
 * language, a whole sentence), then the bare verb. The object is a separate span, so the
 * UI can set it apart and cut it at the right end.
 */

import { readableToolName } from "../tools/name";
import { isNotDone, isNotRead } from "./place";
import { isOpenStatus } from "./trace";
import type { RunStep } from "./view";

/** The sentence, split around its object: `before + object + after`. Without an object `after` is empty. */
export interface StepPhrase {
  readonly before: string;
  readonly object?: string;
  readonly after: string;
  /** The object is a title the server gave (a source), not the tool's own name. */
  readonly named: boolean;
  /** The object is a host: its end says whose site it is, so a long one loses its beginning. */
  readonly site?: true;
}

/** The kind of work a step did. The dictionary (`i18n`, which imports nothing) keeps the same names, and the UI checks they agree by type. */
export type RunVerbWord = "read" | "search" | "write" | "prepare" | "other" | "think";

const PLACE_VERBS: Readonly<Record<string, RunVerbWord>> = { search: "search", site: "read", document: "read", record: "read", letter: "prepare" };

/**
 * What a template should call the step: from its place, then its role. Never guessed from
 * the tool's name: `find_or_create_client` would say "Searching" over a tool that creates.
 */
export function stepVerb(step: RunStep): RunVerbWord {
  if (step.kind === "reasoning" || step.kind === "model") return "think";
  const { role, place } = step.meta;
  const byPlace = place !== undefined && Object.hasOwn(PLACE_VERBS, place.kind) ? PLACE_VERBS[place.kind] : undefined;
  if (byPlace === "prepare") return byPlace;
  if (role === "write") return "write";
  if (role === "propose") return "prepare";
  if (byPlace !== undefined) return byPlace;
  if (role === "read") return "read";
  return role === "retriever" || role === "search" ? "search" : "other";
}

const MARK = "{{object}}";

interface Tense {
  readonly done: string;
  readonly live: string;
}

export interface PhraseWords {
  readonly verb: Readonly<Record<RunVerbWord, Tense>>;
  /** The verbs that can stand without an object. */
  readonly bare: Readonly<Record<"read" | "search" | "prepare", Tense>>;
  /** "Read part of {{object}}", "Not read: {{object}}". */
  readonly readPart: string;
  readonly notRead: string;
  /** "Not done: {{object}}", of a change that failed. */
  readonly notDone: string;
  /** For work that nobody described. */
  readonly working: string;
  readonly done: string;
  /** The generic word for a step kind that is not a tool or a thought (`Approval`, `Handoff`, ...). */
  readonly kind: (kind: string) => string;
}

const said = (text: string): StepPhrase => ({ before: text, after: "", named: false });

/** A template around its object; without one, the template less its mark and the colon before it. */
export function around(template: string, object: string | undefined, extra: Partial<StepPhrase> = {}): StepPhrase {
  const at = template.indexOf(MARK);
  if (object === undefined || at < 0) return said(template.replace(MARK, "").replace(/\s*[:：]\s*$/, "").trim());
  return { before: template.slice(0, at), object, after: template.slice(at + MARK.length), named: false, ...extra };
}

/**
 * `labels` is the host's map by tool name. `object` is what the step touched when only a
 * source names it (the first source's title). `part`: the place was read in part.
 */
export function stepPhrase(step: RunStep, words: PhraseWords, labels: Readonly<Record<string, string>> | undefined, object: string | undefined, part = step.meta.place?.partial === true): StepPhrase {
  const mapped = step.name === undefined ? undefined : labels?.[step.name];
  if (mapped !== undefined && mapped !== "") return said(mapped);
  const { label, summary, place } = step.meta;
  const site = place?.kind === "site" ? { site: true as const } : {};
  if (isNotRead(step)) return around(words.notRead, place?.name ?? label, site);
  if (isNotDone(step)) return around(words.notDone, place?.name, site);

  const verb = stepVerb(step);
  // A step that failed, was stopped or lost its end is not known to have done it: only a good end takes the past tense.
  const tense = step.status === "ok" ? "done" : "live";
  if (verb === "think") {
    // A thought's summary IS its sentence ("Considering user needs for visuals"); the server's label is only the English word for thinking.
    return said(step.kind === "reasoning" && summary ? summary : words.verb.think[isOpenStatus(step.status) ? "live" : "done"]);
  }
  if (place !== undefined) {
    if (part && verb === "read" && tense === "done" && place.name !== undefined) return around(words.readPart, place.name, site);
    if (place.name !== undefined) return around(words.verb[verb][tense], place.name, site);
  }
  if (label !== undefined && label !== "" && place === undefined) return said(label);
  if (step.kind !== "tool") return said(words.kind(step.kind));
  if (object !== undefined) return around(words.verb[verb][tense], object, { named: true });
  if (verb === "read" || verb === "search" || verb === "prepare") {
    // Another program's own tools carry a name and no more: the name says at least which.
    return step.name === undefined || place !== undefined ? said(words.bare[verb][tense]) : around(words.verb[verb][tense], readableToolName(step.name));
  }
  if (step.name === undefined || place !== undefined) return said(tense === "done" ? words.done : words.working);
  return around(words.verb[verb][tense], readableToolName(step.name));
}

/** The phrase as one string (an accessible name, an export). */
export const phraseText = (p: StepPhrase): string => `${p.before}${p.object ?? ""}${p.after}`.trim();
