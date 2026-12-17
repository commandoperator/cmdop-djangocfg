import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { LazyLottiePlayer as LottiePlayer } from './lazy';

// Public CC0 Lottie animations (stable hosts).
const ANIMATIONS = {
  loadingDots: 'https://assets1.lottiefiles.com/packages/lf20_iv4dsx3q.json',
  successCheck:
    'https://lottie.host/4db68bbd-31f6-4cd8-84eb-189de081159a/IGmMCqhzpt.json',
  rocket: 'https://assets3.lottiefiles.com/packages/lf20_x62chJ.json',
} as const;

const DEFAULT_SRC = ANIMATIONS.rocket;

const meta = {
  title: 'Widgets/Visual/Lottie',
  component: LottiePlayer,
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
  argTypes: {
    src: {
      control: 'select',
      options: Object.values(ANIMATIONS),
      table: { category: 'Source' },
      description: 'Animation JSON URL or inline data object.',
    },
    size: {
      control: 'select',
      options: ['xs', 'sm', 'md', 'lg', 'xl', 'full'],
      table: { category: 'Layout' },
    },
    autoplay: {
      control: 'boolean',
      table: { category: 'Playback', defaultValue: { summary: 'true' } },
    },
    loop: {
      control: 'boolean',
      table: { category: 'Playback', defaultValue: { summary: 'true' } },
    },
    speed: {
      control: { type: 'select' },
      options: [0.5, 1, 1.5, 2],
      table: { category: 'Playback', defaultValue: { summary: '1' } },
    },
    direction: {
      control: { type: 'inline-radio' },
      options: [1, -1],
      table: { category: 'Playback', defaultValue: { summary: '1' } },
    },
    controls: {
      control: 'boolean',
      table: { category: 'UI', defaultValue: { summary: 'false' } },
    },
    background: {
      control: 'color',
      table: { category: 'UI' },
    },
    showLoading: {
      control: 'boolean',
      table: { category: 'UI', defaultValue: { summary: 'true' } },
    },
  },
  args: {
    src: DEFAULT_SRC,
    size: 'md',
    autoplay: true,
    loop: true,
    speed: 1,
    direction: 1,
    controls: false,
    showLoading: true,
  },
  render: (args) => (
    <div className="h-64 w-64">
      <LottiePlayer {...args} />
    </div>
  ),
} satisfies Meta<typeof LottiePlayer>;

export default meta;

type Story = StoryObj<typeof meta>;

// -----------------------------------------------------------------------------
// Playground — all controls wired up
// -----------------------------------------------------------------------------

export const Playground: Story = {};

// -----------------------------------------------------------------------------
// Curated presets
// -----------------------------------------------------------------------------

export const FromUrl: Story = {
  args: {
    src: ANIMATIONS.loadingDots,
    autoplay: true,
    loop: true,
  },
};

export const Paused: Story = {
  args: {
    src: ANIMATIONS.rocket,
    autoplay: false,
    controls: true,
  },
};

export const Slow: Story = {
  args: {
    src: ANIMATIONS.rocket,
    speed: 0.5,
    loop: true,
  },
};

export const Fast: Story = {
  args: {
    src: ANIMATIONS.rocket,
    speed: 2,
    loop: true,
  },
};

export const Reverse: Story = {
  args: {
    src: ANIMATIONS.rocket,
    direction: -1,
    loop: true,
  },
};

export const Looped: Story = {
  args: {
    src: ANIMATIONS.successCheck,
    loop: true,
    autoplay: true,
  },
};

// -----------------------------------------------------------------------------
// Interactive controls — play/pause, loop toggle, speed cycle
// -----------------------------------------------------------------------------

export const InteractiveControls: Story = {
  args: {
    src: ANIMATIONS.rocket,
    controls: true,
    autoplay: true,
  },
};

// -----------------------------------------------------------------------------
// Hover to play — animation runs only while the pointer is over it
// -----------------------------------------------------------------------------

export const HoverToPlay: Story = {
  args: {
    src: ANIMATIONS.rocket,
    hoverToPlay: true,
    autoplay: false,
  },
};

// -----------------------------------------------------------------------------
// Error state — invalid URL surfaces a retryable error
// -----------------------------------------------------------------------------

export const ErrorState: Story = {
  args: {
    src: 'https://lottie.host/this-animation-does-not-exist.json',
  },
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 3) ─────────────

// A one-second, empty Lottie document: valid, local, no network.
const TINY_ANIMATION = { v: '5.7.4', fr: 30, ip: 0, op: 30, w: 40, h: 40, layers: [] };
const lottieLog = { loads: 0, errors: [] as string[] };

/**
 * Bad input and unmount: animation data that is not a Lottie document, and a URL that answers 404, each end in the
 * player's error state with `onError`, never an uncaught throw; a valid document loads once and a parent re-render
 * does not load it again; removing a player while its URL is still loading leaves no late update (console gate).
 */
export const BadInputSafety: StoryObj = {
  tags: ['contract'],
  // Reset before render: a warm run mounts and loads before `play` starts.
  beforeEach: () => {
    lottieLog.loads = 0;
    lottieLog.errors = [];
  },
  render: () => {
    function Host() {
      const [tick, setTick] = useState(0);
      const [shown, setShown] = useState(true);
      return (
        <div className="space-y-2">
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render parent {tick}
          </button>
          <button type="button" onClick={() => setShown(false)}>
            Remove loading player
          </button>
          <div className="flex gap-4">
            <section aria-label="Valid">
              <LottiePlayer
                src={TINY_ANIMATION}
                size="sm"
                onLoad={() => {
                  lottieLog.loads += 1;
                }}
              />
            </section>
            <section aria-label="Not a document">
              <LottiePlayer src={{ hello: 'world' }} size="sm" onError={(e) => lottieLog.errors.push(e.message)} />
            </section>
            <section aria-label="Missing">
              <LottiePlayer
                src="/workbench/does-not-exist.json"
                size="sm"
                onError={(e) => lottieLog.errors.push(e.message)}
              />
            </section>
            {shown && (
              <section aria-label="Loading">
                <LottiePlayer src="/workbench/slow-never.json" size="sm" />
              </section>
            )}
          </div>
        </div>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove loading player' }));
    const missing = within(canvas.getByRole('region', { name: 'Missing' }));
    await waitFor(() => expect(missing.getByRole('alert')).toBeInTheDocument(), { timeout: 5000 });
    const notDocument = within(canvas.getByRole('region', { name: 'Not a document' }));
    await waitFor(() => expect(notDocument.getByRole('alert')).toBeInTheDocument(), { timeout: 5000 });
    await waitFor(() => expect(lottieLog.loads).toBe(1), { timeout: 5000 });
    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(lottieLog.loads).toBe(1);
    await expect(lottieLog.errors.length).toBeGreaterThanOrEqual(2);
  },
};
