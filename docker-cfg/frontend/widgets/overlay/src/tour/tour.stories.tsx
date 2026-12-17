import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@djangocfg/ui-core/components';
import {
  Tour,
  TourPopover,
  TourSpotlight,
  useTourContext,
} from '.';

const meta = {
  title: 'Widgets/Overlay/Tour',
  component: Tour,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Guided product tour with steps and popovers. `<Tour>` is uncontrolled — open it ' +
          'with `defaultOpen` or imperatively via `useTourContext().open()`. ' +
          'There is no controlled `open` prop; binding external state to `defaultOpen` is a no-op ' +
          'after the first render.',
      },
    },
  },
  args: {
    steps: [],
    children: null,
  },
} satisfies Meta<typeof Tour>;

export default meta;
type Story = StoryObj<typeof meta>;

const steps = [
  {
    id: 'step1',
    target: '#tour-header',
    title: 'Welcome',
    description: 'This is the header area of the application.',
    placement: 'bottom' as const,
  },
  {
    id: 'step2',
    target: '#tour-sidebar',
    title: 'Navigation',
    description: 'Use the sidebar to navigate between sections.',
    placement: 'right' as const,
  },
  {
    id: 'step3',
    target: '#tour-content',
    title: 'Main Content',
    description: 'Your main workspace appears here.',
    placement: 'top' as const,
  },
];

// Lives *inside* <Tour> so it can call useTourContext().open() —
// the only way to (re)start a tour from outside state.
function StartTourButton() {
  const { open } = useTourContext();
  return (
    <Button onClick={open} size="sm">
      Start tour
    </Button>
  );
}

function TourScaffold({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <Tour steps={steps} defaultOpen={defaultOpen}>
      <div className="space-y-4 p-6">
        <div className="flex items-center justify-between gap-4">
          <div
            id="tour-header"
            className="flex-1 rounded-lg border border-border bg-muted/50 p-4 text-center text-sm font-medium"
          >
            Header
          </div>
          <StartTourButton />
        </div>
        <div className="flex gap-4">
          <div
            id="tour-sidebar"
            className="w-32 rounded-lg border border-border bg-muted/50 p-4 text-center text-sm font-medium"
          >
            Sidebar
          </div>
          <div
            id="tour-content"
            className="flex-1 rounded-lg border border-border bg-muted/50 p-8 text-center text-sm font-medium"
          >
            Main Content
          </div>
        </div>
      </div>
      <TourSpotlight />
      <TourPopover />
    </Tour>
  );
}

/** Click **Start tour** in the header to open the tour at step 1. */
export const Default: Story = {
  render: () => <TourScaffold />,
};

/** `defaultOpen` — tour opens immediately on mount. */
export const OpenByDefault: Story = {
  render: () => <TourScaffold defaultOpen />,
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 4) ─────────────

const tourLog = { completed: 0 };

/**
 * Steps whose target cannot be found: a selector that is not valid CSS threw from `querySelector` and took the page
 * down, and a selector that matches nothing left the tour open and invisible, with no way on or out. Such a step
 * shows centred, the tour walks through to the end, and `onComplete` runs once.
 */
export const MissingTargetSafety: StoryObj = {
  tags: ['contract'],
  beforeEach: () => {
    tourLog.completed = 0;
  },
  render: () => (
    <Tour
      defaultOpen
      onComplete={() => {
        tourLog.completed += 1;
      }}
      steps={[
        { id: 'step-a', target: '#tour-safety-a', title: 'Step A', description: 'A real target.' },
        { id: 'step-b', target: 'div[', title: 'Step B', description: 'Not a valid selector.' },
        { id: 'step-c', target: '#tour-safety-missing', title: 'Step C', description: 'Nothing matches.' },
        { id: 'step-d', target: '#tour-safety-a', title: 'Step D', description: 'Back on a real target.' },
      ]}
    >
      <div className="p-10">
        <Button id="tour-safety-a">Target</Button>
      </div>
      <TourSpotlight />
      <TourPopover />
    </Tour>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    for (const title of ['Step A', 'Step B', 'Step C']) {
      await page.findByText(title, {}, { timeout: 4000 });
      await userEvent.click(page.getByRole('button', { name: 'Next' }));
    }
    await page.findByText('Step D');
    await userEvent.click(page.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(page.queryByText('Step D')).not.toBeInTheDocument());
    await expect(tourLog.completed).toBe(1);
  },
};

/** The steps shrink while the tour stands on a later one: it moves to the new last step instead of going blank. */
export const ShrinkingStepsSafety: StoryObj = {
  tags: ['contract'],
  render: () => {
    function Host() {
      const [count, setCount] = useState(3);
      const steps = [
        { id: 'first', target: '#tour-shrink', title: 'First', description: '1' },
        { id: 'second', target: '#tour-shrink', title: 'Second', description: '2' },
        { id: 'third', target: '#tour-shrink', title: 'Third', description: '3' },
      ].slice(0, count);
      return (
        <Tour defaultOpen steps={steps}>
          <div className="space-x-2 p-10">
            <Button id="tour-shrink">Target</Button>
            <Button onClick={() => setCount(1)}>Shrink</Button>
          </div>
          <TourPopover />
        </Tour>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await page.findByText('First', {}, { timeout: 4000 });
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await page.findByText('Second');
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await page.findByText('Third');
    // Change the steps from outside the popover (a click inside would not dismiss it).
    page.getByRole('button', { name: 'Shrink' }).click();
    await waitFor(() => expect(page.getByText('First')).toBeInTheDocument());
  },
};
