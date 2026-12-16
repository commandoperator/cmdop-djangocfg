/**
 * Fail a story whose component re-renders itself in a loop.
 *
 * An effect that sets state on every render never throws: the page just
 * freezes. On 2026-12-16 `MultiSelectPro` did exactly that (an effect keyed on
 * a `= []` default reset its state every render), and the runner reported only
 * "Failed to run" for the whole gallery file after a long wait, with no story,
 * no component and no reason.
 *
 * This decorator wraps the story in a `React.Profiler` and counts commits. More
 * than `limit` commits a second, three seconds running, is a loop: the
 * guard unmounts the story (which stops the loop and frees the browser), shows
 * why in its place, and the preview `afterEach` fails the story with that text.
 *
 * Per story: `parameters: { renderLoop: { limit: 2000 } }` for a story that
 * really commits that often, or `renderLoop: false` to turn the guard off.
 */
import { Profiler, useRef, useState, type ReactNode } from 'react';
import type { Decorator, StoryContext } from '@storybook/nextjs-vite';

/**
 * A loop is a commit rate that does not drop: more than `limit` commits in each of `SUSTAINED_WINDOWS` consecutive
 * windows. A burst is not a loop: the chat capabilities overview commits ~700 times in its first second while every
 * scenario mounts, then none (measured 2026-12-16). A fast typing test or a 60 fps animation stays far below it.
 */
export const DEFAULT_LIMIT = 300;
export const WINDOW_MS = 1000;
export const SUSTAINED_WINDOWS = 3;

type RenderLoopParameter = false | { limit?: number };

/** True once each of the last `windows` whole windows (the current one included) saw more than `limit` calls. */
export function commitCounter(
  limit: number,
  windowMs: number,
  windows = SUSTAINED_WINDOWS,
  now: () => number = () => performance.now(),
) {
  const counts = new Map<number, number>();
  return (): boolean => {
    const bucket = Math.floor(now() / windowMs);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    for (const key of counts.keys()) if (key <= bucket - windows) counts.delete(key);
    for (let i = 0; i < windows; i++) if ((counts.get(bucket - i) ?? 0) <= limit) return false;
    return true;
  };
}

let tripped: string | null = null;

export function RenderLoopGuard({
  name,
  limit = DEFAULT_LIMIT,
  onTrip,
  children,
}: {
  name: string;
  limit?: number;
  /** Called once with the message; the default records it for `endRenderLoopWatch`. */
  onTrip?: (message: string) => void;
  children: ReactNode;
}) {
  const [stopped, setStopped] = useState<string | null>(null);
  const tooMany = useRef(commitCounter(limit, WINDOW_MS));
  const done = useRef(false);

  if (stopped) {
    return (
      <div role="alert" className="m-4 rounded-md border border-destructive p-4 text-sm text-destructive">
        {stopped}
      </div>
    );
  }

  return (
    <Profiler
      id={name}
      onRender={() => {
        if (done.current || !tooMany.current()) return;
        done.current = true;
        const message =
          `Render loop: "${name}" committed more than ${limit} times a second for ${SUSTAINED_WINDOWS} seconds without settling. ` +
          'Usually an effect sets state from a value that is new on every render (an inline array or object, ' +
          'a `= []` default): key the effect on the contents, or derive the value instead of syncing it. ' +
          'The story was unmounted to stop the loop.';
        if (onTrip) onTrip(message);
        else tripped = message;
        setStopped(message);
      }}
    >
      {children}
    </Profiler>
  );
}

/** Innermost global decorator: it measures the story, not the preview's own providers. */
export const withRenderLoopGuard: Decorator = (Story, context) => {
  const setting = context.parameters?.['renderLoop'] as RenderLoopParameter | undefined;
  if (setting === false) return <Story />;
  return (
    <RenderLoopGuard key={context.id} name={context.id} limit={setting?.limit ?? DEFAULT_LIMIT}>
      <Story />
    </RenderLoopGuard>
  );
};

/** Preview `beforeEach`. */
export function beginRenderLoopWatch(): void {
  tripped = null;
}

/** Preview `afterEach`: fail the story that looped (only under Vitest; interactively the alert is enough). */
export function endRenderLoopWatch(_context: StoryContext): void {
  const message = tripped;
  tripped = null;
  if (message && '__vitest_browser__' in globalThis) throw new Error(message);
}
