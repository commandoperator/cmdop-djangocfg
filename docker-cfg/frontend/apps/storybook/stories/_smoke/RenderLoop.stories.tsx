import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor } from 'storybook/test';
import { RenderLoopGuard } from '../../.storybook/preview/render-loop-guard';

/**
 * Self-test of the render-loop guard (`.storybook/preview/render-loop-guard.tsx`).
 *
 * `Loops` is the 2026-12-16 `MultiSelectPro` fault in miniature: an effect that sets state after every render. It must be caught and stopped, not freeze the page.
 */
function ResetsOnEveryRender() {
  const [renders, setRenders] = useState(0);
  // No dependency list: the effect runs after every render and sets state again. (A `= []` default would be the
  // same fault, but the React Compiler memoizes it in this workbench, so the probe uses the form it cannot hide.)
  useEffect(() => {
    setRenders((n) => n + 1);
  });
  return <p>{renders} renders</p>;
}

/**
 * A burst at mount (like the chat capabilities overview, ~700 commits in its first second), then quiet. Each update
 * is its own task (a MessageChannel message), as many independent mounts are, so React does not see one nested loop.
 */
const burstTiming = { start: 0, end: 0 };

function Burst() {
  const [n, setN] = useState(0);
  if (n === 0 && burstTiming.start === 0) burstTiming.start = performance.now();
  if (n === 600 && burstTiming.end === 0) burstTiming.end = performance.now();
  useEffect(() => {
    if (n >= 600) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => setN((v) => v + 1);
    channel.port2.postMessage(null);
    return () => channel.port1.close();
  }, [n]);
  return <p>{n === 600 ? 'burst done' : 'bursting'}</p>;
}

function Steady() {
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    if (ticks < 50) setTicks(ticks + 1);
  }, [ticks]);
  return <p>{ticks} ticks</p>;
}

const meta = {
  title: '_smoke/RenderLoop',
  tags: ['!dev', 'contract'],
  // The global guard is off here: each story holds its own and asserts on it.
  parameters: { renderLoop: false, docs: { disable: true } },
} satisfies Meta;
export default meta;

// One list per story, never reset in `play`: the guard trips during the first render, before `play` starts.
const loopTrips: string[] = [];
const steadyTrips: string[] = [];
const burstTrips: string[] = [];

export const Loops: StoryObj<typeof meta> = {
  // React's own warning about this loop is the expected output here, not a defect of the story.
  parameters: { consoleAllowed: [/Maximum update depth exceeded/] },
  render: () => (
    <RenderLoopGuard name="probe" onTrip={(message) => loopTrips.push(message)}>
      <ResetsOnEveryRender />
    </RenderLoopGuard>
  ),
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole('alert', {}, { timeout: 8000 });
    await expect(alert).toHaveTextContent(/Render loop: "probe"/);
    await waitFor(() => expect(loopTrips).toHaveLength(1));
  },
};

export const SettlesWithoutTripping: StoryObj<typeof meta> = {
  render: () => (
    <RenderLoopGuard name="steady" onTrip={(message) => steadyTrips.push(message)}>
      <Steady />
    </RenderLoopGuard>
  ),
  play: async ({ canvas }) => {
    await canvas.findByText('50 ticks');
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(steadyTrips).toHaveLength(0);
  },
};

export const BurstIsNotALoop: StoryObj<typeof meta> = {
  render: () => (
    <RenderLoopGuard name="burst" onTrip={(message) => burstTrips.push(message)}>
      <Burst />
    </RenderLoopGuard>
  ),
  play: async ({ canvas }) => {
    await canvas.findByText('burst done', {}, { timeout: 5000 });
    // The probe must really be a burst above the limit, or this story proves nothing.
    await expect(600 / ((burstTiming.end - burstTiming.start) / 1000)).toBeGreaterThan(300);
    // Wait past the sustained span: a burst must not trip it late either.
    await new Promise((resolve) => setTimeout(resolve, 3500));
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(burstTrips).toHaveLength(0);
  },
};
