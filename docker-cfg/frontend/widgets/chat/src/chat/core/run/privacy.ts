/**
 * What the Run block may show of a step, decided on the client as a second lock.
 *
 * The server already redacted: `meta.redaction` says how, and the decoder dropped
 * everything an `omitted` step carried. This only NARROWS that. It never widens
 * it, and it never stands in for it (a client-side mask is not a secret filter:
 * the server's view is the contract). Fail closed throughout: a step with no
 * `redaction` mark, an unknown mode or a mask pattern that does not compile shows
 * less, never more.
 */

import type { RunStep } from "./view";

export type ArgsMode = "hidden" | "keys" | "masked" | "full";
export type ResultMode = "hidden" | "preview" | "full";

export interface RunPrivacyOptions {
  /** Arguments: nothing, the names only (default), values with `maskPatterns` applied, or values as the server sent them (`maskPatterns` still apply). */
  readonly argsMode?: ArgsMode;
  /** The result: nothing, a short preview (default) or the whole view the server sent. */
  readonly resultMode?: ResultMode;
  /** Applied to every shown value and to the result; a match is replaced by `•••`. Strings are regular expressions (case-insensitive). */
  readonly maskPatterns?: readonly (string | RegExp)[];
  /** The preview's length. Default 280. */
  readonly maxPreviewChars?: number;
  /** A public chat: titles, statuses and the server's one-line summaries only. No arguments, results, purpose, query, sources or thought text. */
  readonly labelsOnly?: boolean;
  /** Show the words of a live thought (a tail while it streams, the text once settled). Default false: a thought is counted, not read. */
  readonly showReasoningText?: boolean;
}

export interface ResolvedPrivacy {
  readonly argsMode: ArgsMode;
  readonly resultMode: ResultMode;
  readonly masks: readonly RegExp[];
  readonly maxPreviewChars: number;
  readonly labelsOnly: boolean;
  readonly showReasoningText: boolean;
}

const ARGS_MODES: readonly string[] = ["hidden", "keys", "masked", "full"];
const RESULT_MODES: readonly string[] = ["hidden", "preview", "full"];
export const MASK = "•••";

export function resolvePrivacy(options: RunPrivacyOptions = {}): ResolvedPrivacy {
  const masks: RegExp[] = [];
  let broken = false;
  for (const pattern of options.maskPatterns ?? []) {
    try {
      masks.push(typeof pattern === "string" ? new RegExp(pattern, "gi") : new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`));
    } catch {
      broken = true;
    }
  }
  const labelsOnly = options.labelsOnly === true;
  // A pattern that cannot be applied means a value cannot be masked, so none is shown.
  const argsMode: ArgsMode = labelsOnly || broken ? "hidden" : ARGS_MODES.includes(options.argsMode ?? "") ? (options.argsMode as ArgsMode) : "keys";
  const resultMode: ResultMode = labelsOnly || broken ? "hidden" : RESULT_MODES.includes(options.resultMode ?? "") ? (options.resultMode as ResultMode) : "preview";
  return {
    argsMode,
    resultMode,
    masks,
    maxPreviewChars: Math.max(20, options.maxPreviewChars ?? 280),
    labelsOnly,
    showReasoningText: !labelsOnly && options.showReasoningText === true,
  };
}

/** What the server allowed the detail to carry: a `none` or `masked` mark. Anything else (absent, `omitted`, unknown) is closed. */
export const serverAllows = (step: RunStep): boolean => step.meta.redaction === "none" || step.meta.redaction === "masked";

/** The first source's title, which may stand in a phrase where the server and the host let sources out. */
export const sourceTitle = (step: RunStep, privacy: ResolvedPrivacy): string | undefined =>
  privacy.labelsOnly || !serverAllows(step) ? undefined : step.meta.sources?.[0]?.title;
