import type { PluralCopy } from "@djangocfg/i18n/copy";

/** The statuses a step can be in, as words. */
export type RunStatusWord = "running" | "ok" | "error" | "timeout" | "skipped" | "cancelled" | "denied" | "pending";
/** The kinds of step that have a generic word (a step with no title of its own is called by it). */
export type RunKindWord = "model" | "reasoning" | "tool" | "approval" | "handoff" | "guardrail" | "source" | "error" | "usage" | "note";

/** Copy for the Run block: what the answer did, as a summary line and a timeline. */
export type RunVerbWord = "read" | "search" | "write" | "prepare" | "other" | "think";

/** One verb phrase, settled and while it runs. */
export interface RunVerbCopy {
  readonly done: string;
  readonly live: string;
}

export interface RunCopy {
  /** Names the timeline for a screen reader. */
  readonly label: string;
  readonly working: string;
  /** The settled header: "Worked for 10s". `{{time}}`. */
  readonly worked: string;
  /** The settled header when the server sent no timing. */
  readonly done: string;
  /** A step with no server wording: a phrase per kind of work. `{{object}}` is what it touched (a source's title, else the tool's name); `think` has none. */
  readonly verb: Readonly<Record<RunVerbWord, RunVerbCopy>>;
  /** The same verbs where nothing names the object: "Searching". */
  readonly bare: Readonly<Record<"read" | "search" | "prepare", RunVerbCopy>>;
  /** Only a part of the place was read. `{{object}}`. */
  readonly readPart: string;
  /** The place did not open, whatever the cause. `{{object}}`; also said inside a line, where its first letter is made small. */
  readonly notRead: string;
  /** A change that failed. `{{object}}`. */
  readonly notDone: string;
  /** How "+2" is read aloud. `{{count}}`. */
  readonly andMore: string;
  /** Under an answer for which nothing was opened. `{{object}}`: the site, or several. */
  readonly unopened: string;
  /** The running counter beside the live step. `{{count}}`. */
  readonly tools: PluralCopy;
  /** A count of failed steps. `{{count}}`. */
  readonly failed: string;
  readonly show: string;
  readonly hide: string;
  readonly stepShow: string;
  readonly stepHide: string;
  readonly status: Readonly<Record<RunStatusWord, string>>;
  readonly kind: Readonly<Record<RunKindWord, string>>;
  readonly arguments: string;
  readonly result: string;
  readonly sources: string;
  readonly purpose: string;
  readonly query: string;
  /** `{{input}}` and `{{output}}`. */
  readonly tokens: string;
  /** The server held this step's details back. */
  readonly notShared: string;
  readonly masked: string;
  readonly truncated: string;
  readonly retryable: string;
  readonly copy: string;
  readonly copied: string;
  /** `{{count}}`. */
  readonly more: string;
  /** Settled steps folded past the cap. `{{count}}`. */
  readonly earlier: string;
  /** Steps the server dropped from the stored record. `{{count}}`. */
  readonly omitted: string;
}
