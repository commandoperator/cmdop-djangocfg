import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Masonry, MasonryItem } from '../Masonry';

const meta = {
  title: 'Widgets/Data/Masonry',
  component: Masonry,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Virtualised masonry layout with column balancing and ResizeObserver. ' +
          'Pass either `columnWidth` (responsive — Masonry derives column count from ' +
          'its measured width) or `columnCount` (fixed — Masonry derives column width). ' +
          'Item height is driven by content; do not put inline `height` on `<MasonryItem>`.',
      },
    },
  },
  argTypes: {
    columnWidth: { control: 'number' },
    columnCount: { control: 'number' },
    gap: { control: 'number' },
  },
} satisfies Meta<typeof Masonry>;

export default meta;
type Story = StoryObj<typeof meta>;

const items = [
  { id: 1, title: 'The 900',          body: 'Spin 900 degrees in the air.' },
  { id: 2, title: 'Indy Backflip',    body: 'Backflip in the air while grabbing the board with your back hand.' },
  { id: 3, title: 'Pizza Guy',        body: 'Flip the board like a pizza.' },
  { id: 4, title: 'Rocket Air',       body: 'Grab the nose of your board and point it straight up to the sky.' },
  { id: 5, title: 'Kickflip Backflip', body: 'A kickflip while doing a backflip simultaneously — peak nonsense.' },
  { id: 6, title: 'FS 540',           body: 'Spin frontside 540 degrees in the air.' },
  { id: 7, title: 'Madonna',          body: 'Tail-grab one-foot indy variant, popularised in vert ramps.' },
  { id: 8, title: 'Christ Air',       body: 'Spread your arms and legs out wide while in the air — the classic vert pose.' },
  { id: 9, title: 'Heelflip',         body: 'Flip the board outward with the heel while ollieing.' },
];

export const Default: Story = {
  render: () => (
    <Masonry columnCount={3} gap={12}>
      {items.map((item) => (
        <MasonryItem
          key={item.id}
          className="flex flex-col gap-1 rounded-md border bg-card p-4 text-card-foreground shadow-xs"
        >
          <div className="font-medium text-sm leading-tight sm:text-base">{item.title}</div>
          <span className="text-sm text-muted-foreground">{item.body}</span>
        </MasonryItem>
      ))}
    </Masonry>
  ),
};

export const ResponsiveByColumnWidth: Story = {
  render: () => (
    <Masonry columnWidth={240} gap={12}>
      {items.map((item) => (
        <MasonryItem
          key={item.id}
          className="flex flex-col gap-1 rounded-md border bg-card p-4 text-card-foreground shadow-xs"
        >
          <div className="font-medium text-sm leading-tight sm:text-base">{item.title}</div>
          <span className="text-sm text-muted-foreground">{item.body}</span>
        </MasonryItem>
      ))}
    </Masonry>
  ),
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 1) ─────────────

const tiles = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, height: 60 + (i % 5) * 20 }));

function Tile({ id, height }: { id: number; height: number }) {
  return (
    <div className="rounded-md border bg-card p-2 text-sm" style={{ height }}>
      Tile {id}
    </div>
  );
}

function viewportOf(canvasElement: HTMLElement): HTMLElement {
  return canvasElement.querySelector('[data-slot="masonry"] > div') as HTMLElement;
}

/**
 * A shorter list shrinks the grid: filtering 24 tiles down to 3 must leave 3 tiles and a viewport about as tall as
 * they are, not the height of the 24 (the positioner kept every measured tile). Re-rendering the parent with an
 * inline gap object keeps the layout and does not loop (the harness watches for loops).
 */
export const ShrinkAndReRenderSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [count, setCount] = useState(tiles.length);
      const [tick, setTick] = useState(0);
      return (
        <div className="space-y-2">
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render parent {tick}
          </button>
          <button type="button" onClick={() => setCount(3)}>
            Show 3
          </button>
          <button type="button" onClick={() => setCount(tiles.length)}>
            Show all
          </button>
          <div style={{ width: 480 }}>
            <Masonry columnCount={3} gap={{ column: 8, row: 8 }}>
              {tiles.slice(0, count).map((tile) => (
                <MasonryItem key={tile.id}>
                  <Tile {...tile} />
                </MasonryItem>
              ))}
            </Masonry>
          </div>
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText('Tile 24')).toBeInTheDocument());
    const tall = viewportOf(canvasElement).getBoundingClientRect().height;
    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.getByText('Tile 24')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Show 3' }));
    await waitFor(() => expect(canvas.queryByText('Tile 4')).not.toBeInTheDocument());
    await expect(canvas.getByText('Tile 3')).toBeInTheDocument();
    // Three tiles in three columns: one row, at most the tallest tile plus a gap.
    await waitFor(() => expect(viewportOf(canvasElement).getBoundingClientRect().height).toBeLessThanOrEqual(150));
    await expect(tall).toBeGreaterThan(300);

    await userEvent.click(canvas.getByRole('button', { name: 'Show all' }));
    await waitFor(() => expect(canvas.getByText('Tile 24')).toBeInTheDocument());
  },
};

/** Bad sizes never throw: a negative or fractional column count and a zero column width with no gap. */
export const BadInputSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => (
    <div className="space-y-4" style={{ width: 480 }}>
      {[
        { label: 'negative', props: { columnCount: -2 } },
        { label: 'fraction', props: { columnCount: 2.5 } },
        { label: 'zero width', props: { columnWidth: 0, gap: 0 } },
      ].map(({ label, props }) => (
        <section key={label} aria-label={label}>
          <Masonry {...props}>
            {tiles.slice(0, 4).map((tile) => (
              <MasonryItem key={tile.id}>
                <Tile {...tile} />
              </MasonryItem>
            ))}
          </Masonry>
        </section>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const label of ['negative', 'fraction', 'zero width']) {
      const section = within(canvas.getByRole('region', { name: label }));
      await waitFor(() => expect(section.getByText('Tile 4')).toBeInTheDocument());
    }
  },
};

/** Unmount while tiles are still being measured: no late state update or warning (the console gate sees it). */
export const UnmountSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [shown, setShown] = useState(true);
      return (
        <div className="space-y-2">
          <button type="button" onClick={() => setShown(false)}>
            Remove grid
          </button>
          {shown && (
            <div style={{ width: 480 }}>
              <Masonry columnCount={3}>
                {tiles.map((tile) => (
                  <MasonryItem key={tile.id}>
                    <Tile {...tile} />
                  </MasonryItem>
                ))}
              </Masonry>
            </div>
          )}
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'Remove grid' }).click();
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(canvasElement.querySelector('[data-slot="masonry"]')).toBeNull();
  },
};
