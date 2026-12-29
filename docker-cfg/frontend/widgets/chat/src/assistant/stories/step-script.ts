import type { ScriptStep } from '../session';
import { decodeFrame, type Frame, type StoredMessage } from '../wire';

/**
 * Turns written as the server sends them: raw `trace_step` frames, decoded by the widget's own decoder, or the same steps as a
 * stored message. Nothing here draws or decides anything.
 */

export const RUN: ScriptStep = { frame: { type: 'run', version: 1, thread_id: 't1', message_id: 'a1', client_id: 'c1', seq: 2 }, after: 150 };
export const DONE: ScriptStep = { frame: { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false }, after: 60 };
/** The turn goes on and nothing more comes: the state on screen stands still for the reader. */
export const REST: ScriptStep = { ...DONE, after: 3_600_000 };

/** A visitor's chat: no name, no detail, only where the step went. */
export interface RawStep {
  step_id: string;
  seq: number;
  kind: string;
  status: string;
  started_ms: number;
  duration_ms?: number;
  redaction: 'omitted';
  [key: string]: unknown;
}

let position = 0;
const frameOf = (step: RawStep): Frame => {
  position += 1;
  const frame = decodeFrame({ type: 'trace_step', event_seq: position, step: { v: 1, ...step } });
  if (frame === null) throw new Error(`bad step ${step.step_id}`);
  return frame;
};

export interface Work {
  place?: { kind: string; name?: string; partial?: boolean };
  role?: string;
  label?: string;
  name?: string;
  parent_id?: string;
  /** It did not open. */
  refused?: boolean;
  status?: string;
  summary?: string;
  /** How long it takes, in the server's milliseconds. */
  ms?: number;
}

const settle = ({ refused, ms = 1000, status, ...rest }: Work): Partial<RawStep> => ({
  ...rest,
  status: status ?? (refused ? 'error' : 'ok'),
  // A step whose end was lost has no length either.
  ...(status === 'running' ? {} : { duration_ms: ms }),
  ...(refused ? { error: { code: 'not_opened', retryable: false } } : {}),
});

/** The steps of a turn as a stored trace holds them, one after another. */
export function traceOf(work: readonly Work[], open = false): RawStep[] {
  let at = 400;
  return work.map((item, index) => {
    const started_ms = at;
    at += (item.ms ?? 1000) + 200;
    const base = { step_id: `s${index + 1}`, seq: index + 1, kind: 'tool', started_ms, redaction: 'omitted' as const };
    const { ms: _ms, refused: _refused, status: _status, ...running } = item;
    return open && index === work.length - 1 ? { ...base, ...running, status: 'running' } : ({ ...base, ...settle(item) } as RawStep);
  });
}

/** One step live: its `running` frame, then the settled one when its time is over. */
export function live(index: number, work: Work, startedMs: number, pause = 120): ScriptStep[] {
  const base = { step_id: `s${index}`, seq: index, kind: 'tool', started_ms: startedMs, redaction: 'omitted' as const };
  const { ms = 1000, refused: _refused, status: _status, ...running } = work;
  return [
    { frame: frameOf({ ...base, ...running, status: 'running' }), after: pause },
    { frame: frameOf({ ...base, ...settle(work) } as RawStep), after: ms },
  ];
}

/** A model request: the server sends one before every tool and one before the words, and the reader never sees it. */
export const model = (index: number, startedMs: number, after = 60): ScriptStep => ({ frame: frameOf({ step_id: `m${index}`, seq: index, kind: 'model', name: 'openai/gpt', label: 'Thinking', status: 'running', started_ms: startedMs, redaction: 'omitted' }), after });
export const usage = (index: number, startedMs: number): ScriptStep => ({ frame: frameOf({ step_id: `u${index}`, seq: index, kind: 'usage', name: 'usage', label: 'Usage', status: 'ok', started_ms: startedMs, duration_ms: 0, tokens: { input: 1624, output: 128 }, redaction: 'omitted' }), after: 10 });

/** Everything up to an open step, at once, and then rest. */
export const standing = (work: readonly Work[]): ScriptStep[] => [RUN, model(0, 0, 0), ...traceOf(work, true).map((step): ScriptStep => ({ frame: frameOf(step), after: 0 })), REST];

export const words = (text: string, after = 38): ScriptStep[] => text.split(/(?<=\s)/).map((delta) => ({ frame: { type: 'text_delta', delta }, after }));

export const stored = (over: Partial<StoredMessage>): StoredMessage => ({ id: 'a1', seq: 2, role: 'assistant', text: '', parts: [], status: 'done', error_code: null, created_at: '2026-12-29T10:00:00Z', ...over });

/** A finished answer as the history endpoint returns it. */
export const answered = (work: readonly Work[], text: string, over: Partial<StoredMessage> = {}): StoredMessage => {
  const steps = traceOf(work);
  return stored({ text, trace: { v: 1, steps_count: steps.length, steps }, ...over });
};
