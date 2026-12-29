/**
 * When the live line may change.
 *
 * Tools of a turn start and end within milliseconds of each other, and a line that
 * follows them all is a flicker nobody reads. So a step takes the line once it has
 * lasted, a phrase then stays long enough to be read, and between two steps the last
 * phrase stands until the pause is a pause. What is too fast for the line is in the list.
 *
 * Pure: the caller brings the time and is told when to ask again.
 */

import { isLoudFailure } from "./place";
import { isOpenStatus } from "./trace";
import { isQuietStep } from "./view";
import type { RunStep, RunView } from "./view";
import { stepVerb } from "./phrase";
import { findLast } from "../../utils/find-last";

export const TAKE_MS = 400;
export const HOLD_MS = 800;
export const IDLE_MS = 1500;

/** What the line shows: a step, or no step ("Thinking"). */
export interface Shown {
  readonly stepId: string | null;
  /** The step has ended, and its phrase says so. */
  readonly settled: boolean;
  /** Since when the shown thing goes on, for the seconds beside it. */
  readonly since: number;
}

export interface CalmState {
  readonly shown: Shown;
  /** When `shown` came on. */
  readonly shownAt: number;
  /** When each open step was first seen, by this clock. */
  readonly seen: Readonly<Record<string, number>>;
  /** Since when no step is open; null while one is. */
  readonly restAt: number | null;
}

export const calmStart = (since: number): CalmState => ({ shown: { stepId: null, settled: false, since }, shownAt: since, seen: {}, restAt: since });

const isChange = (verb: string): boolean => verb === "write" || verb === "prepare";
const parentOf = (step: RunStep, steps: readonly RunStep[]): RunStep | undefined =>
  step.meta.parentId === undefined ? undefined : steps.find((s) => s.kind === "tool" && s !== step && s.id.endsWith(`:${step.meta.parentId}`));

/**
 * The steps the line may speak of: a tool's own steps only where they say where they went
 * (they then speak for the tool), and no bookkeeping.
 */
export function lineSteps(view: RunView): { readonly steps: readonly RunStep[]; readonly covered: ReadonlySet<string> } {
  const covered = new Set<string>();
  const steps = view.steps.filter((step) => {
    if (isQuietStep(step)) return false;
    const parent = parentOf(step, view.steps);
    if (parent === undefined) return true;
    if (step.meta.place !== undefined) covered.add(parent.id);
    return step.meta.place !== undefined || isLoudFailure(step);
  });
  return { steps, covered };
}

export function calm(state: CalmState, view: RunView, now: number): { readonly state: CalmState; readonly wakeAt: number | null } {
  const { steps, covered } = lineSteps(view);
  const open = steps.filter((s) => isOpenStatus(s.status));
  const seen = { ...state.seen };
  for (const step of open) seen[step.id] ??= now;
  const own = open.filter((s) => !covered.has(s.id));
  // The newest open step; a change that is being made wins over reading. A tool whose own steps speak waits like a pause.
  const next = findLast(own, (s) => isChange(stepVerb(s))) ?? own.at(-1) ?? open.at(-1);
  const restAt = own.length > 0 ? null : (state.restAt ?? now);
  const held = steps.find((s) => s.id === state.shown.stepId);

  const waits: number[] = [];
  let want: Shown = held !== undefined && !isOpenStatus(held.status) ? { ...state.shown, settled: true } : state.shown;
  const pauseOver = restAt === null ? now : restAt + IDLE_MS;
  if (next !== undefined) {
    const from = seen[next.id] ?? now;
    const ready = Math.max(from + TAKE_MS, covered.has(next.id) ? pauseOver : 0);
    if (now >= ready) want = { stepId: next.id, settled: false, since: from };
    else waits.push(ready);
  } else if (state.shown.stepId !== null) {
    if (now >= pauseOver) want = { stepId: null, settled: false, since: restAt ?? now };
    else waits.push(pauseOver);
  }

  let { shown, shownAt } = state;
  if (want.stepId !== shown.stepId || want.settled !== shown.settled) {
    if (now >= shownAt + HOLD_MS) {
      shown = want;
      shownAt = now;
      // The pause that follows an ended step is still to come.
      if (next === undefined && want.stepId !== null) waits.push(Math.max(pauseOver, now + HOLD_MS));
    } else waits.push(shownAt + HOLD_MS);
  }
  const wakeAt = waits.length === 0 ? null : Math.min(...waits);
  return { state: { shown, shownAt, seen, restAt }, wakeAt };
}

/** Spoken while it works: once after ten seconds, then at most every twenty if it changed, three times in all. */
export interface Said {
  readonly count: number;
  readonly at: number;
  readonly text: string;
}
export const NOTHING_SAID: Said = { count: 0, at: 0, text: "" };

/** When `text` may be spoken, or null when it may not. */
export function sayAt(said: Said, text: string, startedAt: number): number | null {
  if (text === "" || text === said.text || said.count >= 3) return null;
  return said.count === 0 ? startedAt + 10_000 : said.at + 20_000;
}
