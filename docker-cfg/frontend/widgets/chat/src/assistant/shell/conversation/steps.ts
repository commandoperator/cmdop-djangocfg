import { useLayoutEffect, useMemo } from 'react';

import { askForSteps, TRACE_KIND, type ChatAdapter } from '../../../chat/core';
import type { PartRegistry, PartRenderer } from '../../../chat/primitives';
import { createRunRenderer, type RunOptions } from '../../../chat/ui';

/** `AssistantChat steps`: the line with its defaults, without it, or with options. */
export type StepsOption = boolean | RunOptions;

/** The part types a host draws by itself; the line would swallow them. */
const OWN = ['run', 'tool', 'reasoning'] as const;

/**
 * The renderer of the line, and the adapter told to ask for steps. A host with its own drawing of tool calls or
 * thoughts keeps it, and is asked for nothing new, unless it names `steps` itself.
 */
export function useSteps(adapter: ChatAdapter, steps: StepsOption | undefined, renderers: PartRegistry | undefined, dataRenderers: Readonly<Record<string, unknown>>): PartRenderer | undefined {
  const own = OWN.some((type) => renderers?.[type] !== undefined) || dataRenderers[TRACE_KIND] !== undefined;
  const on = steps === undefined ? !own : steps !== false;
  // Before any effect: a stored answer that is still being written is followed from the first one.
  useLayoutEffect(() => askForSteps(adapter, on), [adapter, on]);
  const options = typeof steps === 'object' ? steps : undefined;
  // Copying the trace is for the people who run an agent, so the host names it.
  return useMemo(() => (on ? createRunRenderer({ allowCopy: false, ...options }) : undefined), [on, options]);
}
