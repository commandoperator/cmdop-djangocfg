/**
 * What a step's disclosure shows, under the privacy in force. Read by the opened list only, which loads on the first press.
 */

import { NOT_OPENED } from "./place";
import { MASK, serverAllows, type ResolvedPrivacy } from "./privacy";
import type { RunStep } from "./view";
import type { StepRef, StepTokens } from "../conversation/parts";

function mask(text: string, masks: readonly RegExp[]): string {
  return masks.reduce((out, re) => out.replace(re, MASK), text);
}

function valueText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return MASK;
  }
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}…` : text);

export interface StepDetail {
  readonly purpose?: string;
  readonly query?: string;
  /** Argument names with their values, when the mode shows them (else just names). */
  readonly args?: readonly { readonly key: string; readonly value?: string }[];
  readonly result?: string;
  readonly resultClipped?: boolean;
  readonly sources?: readonly StepRef[];
  readonly tokens?: StepTokens;
  readonly costUsd?: number;
  readonly model?: string;
  readonly errorCode?: string;
  readonly retryable?: boolean;
  /** The server held its details back for this step (say so, rather than show an empty box). */
  readonly notShared: boolean;
  /** The server masked some values. */
  readonly masked: boolean;
  /** The server shortened the result. */
  readonly truncated: boolean;
}

export const NO_DETAIL: StepDetail = { notShared: false, masked: false, truncated: false };

/** What a step's disclosure shows, under the privacy in force. */
export function detailOf(step: RunStep, privacy: ResolvedPrivacy): StepDetail {
  if (privacy.labelsOnly) return NO_DETAIL;
  const { meta } = step;
  const allowed = serverAllows(step);
  const base = {
    ...(meta.tokens === undefined ? {} : { tokens: meta.tokens }),
    ...(meta.costUsd === undefined ? {} : { costUsd: meta.costUsd }),
    ...(meta.model === undefined ? {} : { model: meta.model }),
    ...(meta.errorCode === undefined || meta.errorCode === NOT_OPENED ? {} : { errorCode: meta.errorCode }),
    ...(meta.retryable === undefined ? {} : { retryable: meta.retryable }),
  };
  if (!allowed) return { ...base, notShared: meta.redaction === "omitted", masked: false, truncated: false };

  const { masks } = privacy;
  const args =
    privacy.argsMode === "hidden" || meta.argsView === undefined
      ? undefined
      : Object.entries(meta.argsView).map(([key, value]) => (privacy.argsMode === "keys" ? { key } : { key, value: clip(mask(valueText(value), masks), 400) }));
  const raw = privacy.resultMode === "hidden" ? undefined : meta.resultView;
  const result = raw === undefined ? undefined : mask(privacy.resultMode === "preview" ? clip(raw, privacy.maxPreviewChars) : raw, masks);
  return {
    ...base,
    ...(meta.purpose === undefined ? {} : { purpose: mask(meta.purpose, masks) }),
    ...(meta.query === undefined ? {} : { query: mask(meta.query, masks) }),
    ...(args === undefined || args.length === 0 ? {} : { args }),
    ...(result === undefined ? {} : { result, resultClipped: privacy.resultMode === "preview" && raw !== undefined && raw.length > privacy.maxPreviewChars }),
    ...(meta.sources === undefined || meta.sources.length === 0 ? {} : { sources: meta.sources }),
    notShared: false,
    masked: meta.redaction === "masked",
    truncated: meta.truncated === true,
  };
}

/** Whether a disclosure has anything to open. That the server shares no detail is not a thing to open: every row of a public chat would open onto that one sentence. */
export function hasDetail(detail: StepDetail): boolean {
  return (
    detail.purpose !== undefined ||
    detail.query !== undefined ||
    detail.args !== undefined ||
    detail.result !== undefined ||
    detail.sources !== undefined ||
    detail.tokens !== undefined ||
    detail.costUsd !== undefined ||
    detail.errorCode !== undefined
  );
}

/** The words of a thought, when the host allows them: the whole text, or only its last `tail` characters. */
export function thoughtText(step: RunStep, privacy: ResolvedPrivacy, tail?: number): string | undefined {
  if (!privacy.showReasoningText || step.part.type !== "reasoning" || step.part.text === "") return undefined;
  const text = mask(step.part.text, privacy.masks);
  return tail !== undefined && text.length > tail ? `…${text.slice(-tail)}` : text;
}
