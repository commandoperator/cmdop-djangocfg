import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Badge, BadgeOverflow, Button } from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Data/BadgeOverflow',
  component: BadgeOverflow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A container that measures and truncates badges into a limited number of lines with an overflow counter.',
      },
    },
  },
  argTypes: {
    lineCount: { control: 'number' },
  },
  args: {
    items: [],
    renderBadge: () => null,
  },
} satisfies Meta<typeof BadgeOverflow>;

export default meta;
type Story = StoryObj<typeof meta>;

const items = [
  'React', 'TypeScript', 'Tailwind', 'Node.js', 'PostgreSQL',
  'Docker', 'GraphQL', 'Redis', 'Next.js', 'Vite',
];

export const Default: Story = {
  render: () => (
    <div className="w-80">
      <BadgeOverflow
        items={items}
        renderBadge={(item) => (
          <Badge variant="secondary">{item}</Badge>
        )}
      />
    </div>
  ),
};

export const SingleLine: Story = {
  render: () => (
    <div className="w-80">
      <BadgeOverflow
        items={items}
        lineCount={1}
        renderBadge={(item) => (
          <Badge variant="outline">{item}</Badge>
        )}
      />
    </div>
  ),
};

export const TwoLines: Story = {
  render: () => (
    <div className="w-80">
      <BadgeOverflow
        items={items}
        lineCount={2}
        renderBadge={(item) => (
          <Badge variant="secondary">{item}</Badge>
        )}
      />
    </div>
  ),
};

export const CustomOverflow: Story = {
  render: () => (
    <div className="w-80">
      <BadgeOverflow
        items={items}
        lineCount={1}
        renderBadge={(item) => (
          <Badge variant="default">{item}</Badge>
        )}
        renderOverflow={(count) => (
          <Badge variant="destructive">+{count} more</Badge>
        )}
      />
    </div>
  ),
};

export const WithObjects: Story = {
  render: () => (
    <div className="w-80">
      <BadgeOverflow
        items={[
          { id: 1, name: 'Feature' },
          { id: 2, name: 'Bugfix' },
          { id: 3, name: 'Refactor' },
          { id: 4, name: 'Docs' },
          { id: 5, name: 'Tests' },
          { id: 6, name: 'CI/CD' },
        ]}
        getBadgeLabel={(item) => item.name}
        lineCount={1}
        renderBadge={(item) => (
          <Badge variant="outline">{item.name}</Badge>
        )}
      />
    </div>
  ),
};

/** The host for `Safety`: a frame whose width the play changes, and a parent that re-renders with a new `items` array. */
function SafetyHost() {
  const [width, setWidth] = useState(320);
  const [renders, setRenders] = useState(0);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setWidth((w) => (w === 320 ? 1400 : 320))}>
          {width === 320 ? 'Widen' : 'Narrow'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRenders((n) => n + 1)}>
          Re-render ({renders})
        </Button>
      </div>
      <div style={{ width }}>
        <BadgeOverflow
          data-testid="badges"
          items={[...items]}
          lineCount={1}
          renderBadge={(item) => <Badge variant="secondary">{item}</Badge>}
          renderOverflow={(count) => <Badge variant="outline">+{count}</Badge>}
        />
      </div>
    </div>
  );
}

function shown(root: HTMLElement) {
  const texts = [...root.children].map((child) => child.textContent ?? '');
  const more = texts.find((text) => /^\+\d+$/.test(text));
  return { badges: texts.filter((text) => text !== more).length, hidden: more ? Number(more.slice(1)) : 0 };
}

/**
 * Safety (complex-components plan, step 4): the badges are measured, so ten tags in 320px show one line and a
 * "+N" counter that adds up to ten; widening the frame shows them all, narrowing brings the counter back (the
 * resize observer settles, no loop); a parent re-render with a new `items` array changes nothing.
 */
export const Safety: Story = {
  render: () => <SafetyHost />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const root = () => canvas.getByTestId('badges');

    await waitFor(() => expect(shown(root()).hidden).toBeGreaterThan(0));
    const narrow = shown(root());
    await expect(narrow.badges + narrow.hidden).toBe(items.length);

    await userEvent.click(canvas.getByRole('button', { name: 'Widen' }));
    await waitFor(() => expect(shown(root())).toEqual({ badges: items.length, hidden: 0 }));

    await userEvent.click(canvas.getByRole('button', { name: 'Narrow' }));
    await waitFor(() => expect(shown(root())).toEqual(narrow));

    await userEvent.click(canvas.getByRole('button', { name: /Re-render/ }));
    await userEvent.click(canvas.getByRole('button', { name: /Re-render/ }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(shown(root())).toEqual(narrow);
  },
};
