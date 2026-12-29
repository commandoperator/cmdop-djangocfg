/**
 * The Run block's model: what a turn DID, read from its parts.
 *
 * Headless and pure. The step list is derived from the parts (a tool call, a
 * thought, a `trace` data part), never stored a second time, so a live turn and a
 * reloaded one produce the same view. The UI reads only this.
 */

import type { MessagePart, StepMeta, StepStatus } from "../conversation/parts";
import { readableToolName } from "../tools/name";
import { isLoudFailure, isNotRead } from "./place";
import { isOpenStatus, readTraceData, UNNAMED_TOOL } from "./trace";
import { findLast } from "../../utils/find-last";

export type RunStatus = "running" | "ok" | "error" | "cancelled";

export interface RunStep {
  readonly id: string;
  /** `tool`, `reasoning`, or the kind of a trace step (`model`, `usage`, `error`, `note`, ...). */
  readonly kind: string;
  readonly status: StepStatus;
  /** The tool or model the step is about. */
  readonly name?: string;
  readonly meta: StepMeta;
  readonly part: MessagePart;
}

export interface RunCounts {
  readonly tools: number;
  readonly ok: number;
  /** Failures to look at; a page that did not open is not one (`isNotRead`). */
  readonly failed: number;
  readonly cancelled: number;
  readonly running: number;
}

export interface RunView {
  readonly status: RunStatus;
  /** The step in flight, when one is (a model request is not a step to a reader). */
  readonly current?: RunStep;
  readonly counts: RunCounts;
  /** Wall time up to the end of the last step, from the server's own offsets; absent when the server sent none. */
  readonly totalMs?: number;
  readonly steps: readonly RunStep[];
  /** Steps the stored record dropped (its own cap), when it says so. */
  readonly omitted?: number;
}

/** An outcome that went wrong (not a stop: a stopped call failed at nothing known). */
export const isFailedStatus = (status: StepStatus): boolean => status === "error" || status === "timeout" || status === "denied";

/** A step the reader must not lose: it failed, it was stopped, or it is still going. */
export const isPinnedStep = (step: RunStep): boolean => isNotRead(step) || isFailedStatus(step.status) || step.status === "cancelled" || isOpenStatus(step.status);

function toolStatus(part: MessagePart & { type: "tool" }): StepStatus {
  if (part.meta?.status !== undefined) return part.meta.status;
  switch (part.toolState.state) {
    case "output-available":
      return "ok";
    case "output-error":
      return "error";
    default:
      return "running";
  }
}

/** One part as a step, or null when it is not one (text, an attachment, a card). */
export function stepOf(part: MessagePart): RunStep | null {
  if (part.type === "tool") {
    const status = toolStatus(part);
    return { id: part.id, kind: "tool", status, ...(part.toolName === UNNAMED_TOOL ? {} : { name: part.toolName }), meta: { ...part.meta, status }, part };
  }
  if (part.type === "reasoning") {
    const status = part.meta?.status ?? (part.streaming === true ? "running" : "ok");
    return { id: part.id, kind: "reasoning", status, meta: { ...part.meta, status }, part };
  }
  const trace = readTraceData(part);
  if (trace === null) return null;
  const status = trace.meta.status ?? "ok";
  return { id: part.id, kind: trace.kind, status, ...(trace.name === undefined ? {} : { name: trace.name }), meta: { ...trace.meta, status }, part };
}

function totalOf(steps: readonly RunStep[]): number | undefined {
  const timed = steps.filter((s) => s.meta.startedMs !== undefined);
  // The model request that writes the answer ends with it: counted, "Read example.com · 8s" would grow while the reader reads.
  const work = timed.filter((s) => !isQuietStep(s));
  if (work.length > 0) {
    const start = Math.min(...timed.map((s) => s.meta.startedMs ?? 0));
    const end = Math.max(...work.map((s) => (s.meta.startedMs ?? 0) + (s.meta.durationMs ?? 0)));
    return end > start ? end - start : undefined;
  }
  const sum = steps.reduce((total, s) => total + (s.meta.durationMs ?? 0), 0);
  return sum > 0 ? sum : undefined;
}

/** A step whose end never came though the turn came to its own: how it went is not known, and nobody stopped it. */
const lostEnd = (step: RunStep): RunStep =>
  isOpenStatus(step.status) || step.status === "cancelled" ? { ...step, status: "skipped", meta: { ...step.meta, status: "skipped" } } : step;

/**
 * The view of a run: its parts, in arrival order, summarised. Parts that are not steps are skipped.
 * `complete`: the turn ended well, so no step of it reads as stopped.
 */
export function selectRun(parts: readonly MessagePart[], complete = false): RunView {
  let omitted = 0;
  const steps = parts.flatMap((part) => {
    const step = stepOf(part);
    if (step === null) return [];
    // "N steps were not kept" is a note about the record, not a step of the run.
    const dropped = readTraceData(part)?.omitted;
    if (dropped !== undefined) {
      omitted += dropped;
      return [];
    }
    return [complete ? lostEnd(step) : step];
  });
  const tools = steps.filter((s) => s.kind === "tool");
  const failed = steps.filter(isLoudFailure).length;
  const counts: RunCounts = {
    tools: tools.length,
    ok: tools.filter((s) => s.status === "ok" || s.status === "skipped").length,
    failed,
    cancelled: steps.filter((s) => s.status === "cancelled" && !isQuietStep(s)).length,
    running: steps.filter((s) => isOpenStatus(s.status) && !isQuietStep(s)).length,
  };
  const current = findLast(steps, (s) => isOpenStatus(s.status) && !isQuietStep(s));
  const status: RunStatus = counts.running > 0 ? "running" : counts.failed > 0 ? "error" : counts.cancelled > 0 ? "cancelled" : "ok";
  const totalMs = totalOf(steps);
  return { status, counts, steps, ...(omitted > 0 ? { omitted } : {}), ...(current === undefined ? {} : { current }), ...(totalMs === undefined ? {} : { totalMs }) };
}

/**
 * The words a step is called by: the host's map (by tool name), then the server's own
 * `label`, then the tool's readable name, then the kind's generic word. Never a raw
 * `mcp__` name.
 */
export function stepTitle(step: RunStep, hostLabels: Readonly<Record<string, string>> | undefined, kindWord: (kind: string) => string): string {
  const mapped = step.name === undefined ? undefined : hostLabels?.[step.name];
  if (mapped !== undefined && mapped !== "") return mapped;
  if (step.meta.label !== undefined && step.meta.label !== "") return step.meta.label;
  if (step.kind === "tool" && step.name !== undefined) return readableToolName(step.name);
  return kindWord(step.kind);
}

/**
 * Bookkeeping: a model request, a usage line and a thought without words are sent, stored and
 * kept, but they draw nothing of their own. So they neither end the word "Thinking" nor open a
 * block, least of all the usage line that closes a turn and arrives after its text.
 */
const BOOKKEEPING = new Set(["model", "usage", "note"]);

export function isQuietStep(step: RunStep): boolean {
  if (BOOKKEEPING.has(step.kind)) return true;
  return step.part.type === "reasoning" && step.part.text === "" && (step.meta.summary ?? "") === "";
}

export function isVisiblePart(part: MessagePart): boolean {
  if (part.type === "text") return part.text !== "";
  const step = stepOf(part);
  return step === null || !isQuietStep(step);
}

/** The last thing the reader sees is a step: the agent is at work, and its line speaks for the turn. */
export function endsInStep(parts: readonly MessagePart[]): boolean {
  const last = findLast(parts, isVisiblePart);
  return last !== undefined && stepOf(last) !== null;
}
