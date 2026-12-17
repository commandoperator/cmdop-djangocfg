import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { LazyImageViewer as ImageViewer } from '.';

const SAMPLES = [
  {
    file: { name: 'mountains.jpg', path: 'mountains' },
    src: '/workbench/img/photo-d3eb1a16.svg',
  },
  {
    file: { name: 'forest.jpg', path: 'forest' },
    src: '/workbench/img/photo-7d0a883c.svg',
  },
  {
    file: { name: 'lake.jpg', path: 'lake' },
    src: '/workbench/img/photo-41069417.svg',
  },
  {
    file: { name: 'city.jpg', path: 'city' },
    src: '/workbench/img/photo-13cf9d11.svg',
  },
  {
    file: { name: 'wildlife.jpg', path: 'wildlife' },
    src: '/workbench/img/photo-09cfa977.svg',
  },
];

const LARGE_SAMPLES = SAMPLES.map((s) => ({
  ...s,
  src: s.src.replace('w=1600', 'w=3200'),
}));

const meta = {
  title: 'Widgets/Media/Viewer',
  component: ImageViewer,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Image viewer with wheel-zoom, pan, rotation, flip, and gallery navigation. Pass either `src` (URL) or `content` (ArrayBuffer/base64) per item. Toolbar and info are always rendered by the component; `inDialog` hides the expand button when already mounted inside a dialog.',
      },
    },
  },
  argTypes: {
    initialIndex: {
      control: { type: 'number', min: 0, max: 4, step: 1 },
      description: 'Index of the image to open first.',
      table: { category: 'Gallery' },
    },
    inDialog: {
      control: 'boolean',
      description: 'Hide the expand-to-fullscreen button (use when already inside a dialog).',
      table: { category: 'Chrome' },
    },
  },
} satisfies Meta<typeof ImageViewer>;

export default meta;

type Story = StoryObj<typeof meta>;

const renderFrame: Story['render'] = (args) => (
  <div className="h-[500px] w-[720px]">
    <ImageViewer {...args} />
  </div>
);

export const Playground: Story = {
  args: {
    images: SAMPLES,
    initialIndex: 0,
    inDialog: false,
  },
  render: renderFrame,
};

export const Single: Story = {
  args: { images: SAMPLES.slice(0, 1) },
  render: renderFrame,
};

export const Gallery: Story = {
  args: { images: SAMPLES, initialIndex: 0 },
  render: renderFrame,
};

export const GalleryMode: Story = Gallery;

export const WithToolbar: Story = {
  args: { images: SAMPLES.slice(0, 3), initialIndex: 1 },
  render: renderFrame,
  parameters: {
    docs: {
      description: {
        story:
          'Default chrome: zoom presets, rotate, flip H/V, and gallery prev/next are rendered above the canvas.',
      },
    },
  },
};

export const WithInfo: Story = {
  args: { images: SAMPLES.slice(0, 2), initialIndex: 0 },
  render: renderFrame,
  parameters: {
    docs: {
      description: {
        story:
          'ImageInfo (filename + intrinsic dimensions) is rendered by the viewer once the image resolves.',
      },
    },
  },
};

export const NoChrome: Story = {
  args: { images: SAMPLES.slice(0, 1), inDialog: true },
  render: renderFrame,
  parameters: {
    docs: {
      description: {
        story:
          '`inDialog` removes the expand button — use this when the viewer is already mounted inside a fullscreen dialog.',
      },
    },
  },
};

export const LargeImages: Story = {
  args: { images: LARGE_SAMPLES, initialIndex: 0 },
  render: renderFrame,
  parameters: {
    docs: {
      description: {
        story:
          'Higher-resolution sources (w=3200) exercise progressive loading and the LQIP placeholder path.',
      },
    },
  },
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 3) ─────────────

const three = SAMPLES.slice(0, 3);

/**
 * Two embedded viewers on one page: the arrow keys page only the focused one. They were page-wide, so one arrow
 * turned every viewer on the page (and an arrow in a slider or a menu turned them too).
 */
export const KeyboardScopeSafety: StoryObj = {
  tags: ['contract'],
  render: () => (
    <div className="flex gap-4">
      <section aria-label="First viewer" className="h-[260px] w-[360px]">
        <ImageViewer images={three} />
      </section>
      <section aria-label="Second viewer" className="h-[260px] w-[360px]">
        <ImageViewer images={three} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = within(await canvas.findByRole('region', { name: 'First viewer' }));
    const second = within(canvas.getByRole('region', { name: 'Second viewer' }));
    const firstGroup = await first.findByRole('group', { name: 'mountains.jpg' }, { timeout: 5000 });
    await second.findByRole('group', { name: 'mountains.jpg' });

    firstGroup.focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(first.getByRole('group', { name: 'forest.jpg' })).toBeInTheDocument());
    await expect(second.getByRole('group', { name: 'mountains.jpg' })).toBeInTheDocument();

    // Focus elsewhere: an arrow turns neither.
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard('{ArrowRight}');
    await expect(first.getByRole('group', { name: 'forest.jpg' })).toBeInTheDocument();
    await expect(second.getByRole('group', { name: 'mountains.jpg' })).toBeInTheDocument();
  },
};

const withBroken = [
  SAMPLES[0]!,
  { file: { name: 'missing.jpg', path: 'missing' }, src: '/workbench/img/does-not-exist.svg' },
  SAMPLES[2]!,
];

/**
 * A broken picture in a gallery: the message shows in the frame and the gallery controls stay, so the visitor can
 * page past it (the whole viewer used to be replaced by the message, with no way on).
 */
export const BrokenImageSafety: StoryObj = {
  tags: ['contract'],
  render: () => (
    <div className="h-[300px] w-[480px]">
      <ImageViewer images={withBroken} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('group', { name: 'mountains.jpg' }, { timeout: 5000 });
    await userEvent.click(canvas.getByRole('button', { name: /next/i }));
    await canvas.findByRole('group', { name: 'missing.jpg' });
    await waitFor(() => expect(canvas.getByRole('alert')).toBeInTheDocument(), { timeout: 4000 });
    await userEvent.click(canvas.getByRole('button', { name: /next/i }));
    await canvas.findByRole('group', { name: 'lake.jpg' });
    await waitFor(() => expect(canvas.queryByRole('alert')).not.toBeInTheDocument());
  },
};
