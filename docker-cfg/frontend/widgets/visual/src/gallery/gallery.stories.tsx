import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { syntheticClip } from '@djangocfg/widget-video/testing';
import {
  Gallery,
  GalleryCompact,
  GalleryGrid,
  GalleryImageRenderer,
  GalleryLightbox,
  type GalleryMediaItem,
} from '.';

// Public test media: MDN's CC0 clip and Mux's HLS test stream.
const CLIP = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

/** A vertical poster drawn inline (a reel's first frame stand-in). */
const REEL_POSTER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3a5f"/><stop offset="1" stop-color="#0f766e"/></linearGradient></defs><rect width="540" height="960" fill="url(#g)"/><circle cx="270" cy="430" r="64" fill="#fff" opacity=".85"/></svg>',
  );

const CAT: GalleryMediaItem = { id: '1', src: '/workbench/img/photo-cd83770a.svg', alt: 'Cat' };
const DOG: GalleryMediaItem = { id: '2', src: '/workbench/img/photo-3263b982.svg', alt: 'Dog' };
const BIRDS: GalleryMediaItem = { id: '3', src: '/workbench/img/photo-702a89c3.svg', alt: 'Birds' };
const MOUNTAINS: GalleryMediaItem = { id: '4', src: '/workbench/img/photo-ac1989e1.svg', alt: 'Mountains' };
const FOREST: GalleryMediaItem = { id: '5', src: '/workbench/img/photo-5e921650.svg', alt: 'Forest' };
const FIELD: GalleryMediaItem = { id: '6', src: '/workbench/img/photo-e8d99fca.svg', alt: 'Field' };

const IMAGES: GalleryMediaItem[] = [CAT, DOG, BIRDS, MOUNTAINS, FOREST, FIELD];

const MIXED: GalleryMediaItem[] = [
  CAT,
  {
    id: 'v1',
    type: 'video',
    src: '/workbench/img/photo-05e83a60.svg',
    videoSrc: CLIP,
    videoType: 'video/mp4',
    duration: 5,
    alt: 'A flower opening',
    title: 'A flower opening',
    caption: 'Five seconds, CC0 sample clip.',
  },
  DOG,
  BIRDS,
  {
    id: 'v2',
    type: 'video',
    src: '/workbench/img/photo-0b751f3e.svg',
    videoSrc: HLS,
    duration: 634,
    alt: 'An animated short (HLS)',
    title: 'An animated short',
  },
  MOUNTAINS,
];

const meta = {
  title: 'Widgets/Visual/Gallery',
  component: GalleryCompact,
  tags: ['autodocs'],
  parameters: {
    a11y: { test: 'error' },
    layout: 'centered',
    docs: {
      description: {
        component:
          'Gallery surface kit: `GalleryCompact` (card carousel), `GalleryGrid` (Airbnb-style mosaic), and `Gallery` (orchestrator with thumbnails + lightbox). Mix images and videos via `type: "video"` on items.',
      },
    },
  },
  args: { images: IMAGES },
} satisfies Meta<typeof GalleryCompact>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Playground for `GalleryCompact` — tune the carousel surface used inside cards.
 */
export const Playground: Story = {
  args: {
    aspectRatio: '16/9',
    showDots: true,
    showArrows: true,
    showCounter: true,
    enableZoom: true,
    maxDots: 5,
  },
  argTypes: {
    aspectRatio: {
      control: 'inline-radio',
      options: ['16/9', '4/3', '3/2', '1/1', 'auto'],
      table: { category: 'Layout' },
    },
    showDots: { control: 'boolean', table: { category: 'Chrome' } },
    showArrows: { control: 'boolean', table: { category: 'Chrome' } },
    showCounter: { control: 'boolean', table: { category: 'Chrome' } },
    enableZoom: { control: 'boolean', table: { category: 'Behaviour' } },
    maxDots: {
      control: { type: 'number', min: 1, max: 10, step: 1 },
      table: { category: 'Chrome' },
    },
  },
  render: (args) => (
    <div className="w-[640px]">
      <GalleryCompact {...args} />
    </div>
  ),
};

/**
 * Compact carousel inside a typical product card — the most common deployment.
 */
export const CompactCarousel: Story = {
  render: () => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-[720px]">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-xl border border-border overflow-hidden bg-card">
          <GalleryCompact
            images={IMAGES}
            aspectRatio="4/3"
            showDots
            showCounter
            maxDots={5}
            label={`Photos of listing ${i + 1}`}
          />
          <div className="p-4">
            <h3 className="font-medium text-sm">Listing {i + 1}</h3>
            <p className="text-xs text-muted-foreground">$24,900 · 12k miles</p>
          </div>
        </div>
      ))}
    </div>
  ),
};

/**
 * Airbnb-style grid mosaic — layout auto-picks from image count, but you can pin one.
 */
export const GridMasonry: Story = {
  render: () => (
    <div className="space-y-8 w-[820px]">
      <div>
        <div className="text-xs font-medium text-muted-foreground mb-2">{'layout="mosaic-5"'}</div>
        <GalleryGrid images={IMAGES} layout="mosaic-5" rounded="lg" gap={2} showMoreBadge />
      </div>
      <div>
        <div className="text-xs font-medium text-muted-foreground mb-2">{'layout="hero-left"'}</div>
        <GalleryGrid images={IMAGES.slice(0, 3)} layout="hero-left" rounded="lg" gap={2} />
      </div>
      <div>
        <div className="text-xs font-medium text-muted-foreground mb-2">{'layout="grid-2x2"'}</div>
        <GalleryGrid images={IMAGES.slice(0, 4)} layout="grid-2x2" rounded="lg" gap={2} />
      </div>
    </div>
  ),
};

/**
 * Full `Gallery` orchestrator — main image, thumbnail strip, click to open lightbox.
 */
export const Lightbox: Story = {
  render: () => (
    <div className="w-[820px]">
      <Gallery
        images={IMAGES}
        previewMode="carousel"
        showThumbnails
        showControls
        showCounter
        enableLightbox
        enableKeyboard
        aspectRatio={16 / 9}
      />
    </div>
  ),
};

/**
 * Mixed media — video items show their poster with a play mark and length; the lightbox plays them in the django-cfg
 * video player (file or HLS), with the arrows still changing slides.
 */
export const MixedMedia: Story = {
  render: () => (
    <div className="w-[820px]">
      <Gallery
        images={MIXED}
        previewMode="carousel"
        showThumbnails
        showControls
        showCounter
        enableLightbox
        enableKeyboard
        aspectRatio={16 / 9}
      />
    </div>
  ),
};

/** Photos and vertical reels in one list: a reel opens in the lightbox at its own 9:16 shape, never in a wide letterbox. */
function ReelsLightbox() {
  const [items, setItems] = useState<GalleryMediaItem[] | null>(null);
  const [index, setIndex] = useState(1);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let url: string | null = null;
    void syntheticClip({ width: 540, height: 960, seconds: 4, label: 'Reel' }).then((made) => {
      url = made;
      setItems([
        CAT,
        { id: 'reel', type: 'video', src: REEL_POSTER, videoSrc: made ?? CLIP, width: 540, height: 960, duration: 4, alt: 'A guest reel', title: 'Guests at the top', caption: 'Recorded on day three.' },
        MOUNTAINS,
        { id: 'wide', type: 'video', src: MOUNTAINS.src, videoSrc: CLIP, duration: 5, alt: 'A flower opening', title: 'A flower opening' },
      ]);
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  if (!items) return <p className="text-sm text-muted-foreground">Recording a reel…</p>;
  return (
    <>
      <button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => setOpen(true)}>
        Open the lightbox
      </button>
      <GalleryLightbox open={open} onClose={() => setOpen(false)} images={items} currentIndex={index} onIndexChange={setIndex} title="Guest reviews" />
    </>
  );
}

export const ReelsInLightbox: Story = { render: () => <ReelsLightbox />, parameters: { layout: 'padded' } };

export const ReelsInLightboxPhone: Story = {
  render: () => <ReelsLightbox />,
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'iphone14', isRotated: false } },
};

/** The grid marks videos with a play disc and their length. */
export const GridWithVideo: Story = {
  render: () => (
    <div className="w-[820px]">
      <GalleryGrid images={MIXED} onImageClick={() => {}} />
    </div>
  ),
};

/**
 * The app's own image element. A Next.js app passes `next/image` here; this story's renderer stands in for it: it
 * asks for a width-sized URL (as an optimizer would) and marks each picture, so you see the gallery used it.
 */
export const CustomImageRenderer: Story = {
  render: () => (
    <GalleryImageRenderer
      render={({ src, alt, fit, priority, className, onLoad, onError }) => (
        <img
          src={src.replace('w=900', fit === 'contain' ? 'w=1600' : 'w=600')}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          data-renderer="app"
          className={className}
          onLoad={onLoad}
          onError={onError}
        />
      )}
    >
      <GalleryGrid images={IMAGES} />
    </GalleryImageRenderer>
  ),
  parameters: { layout: 'padded' },
};

/** A landscape photo stand-in drawn inline, so the gesture test needs no network. */
const landscape = (from: string, to: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#g)"/><path d="M0 700 L400 420 L700 640 L1050 380 L1600 720 V1000 H0Z" fill="#3f4a3c"/></svg>`,
  );

const LANDSCAPES: GalleryMediaItem[] = [
  { id: 'l1', src: landscape('#cfd8e3', '#8fa3b8'), alt: 'Lakes between the hills', title: 'Lakes between the hills' },
  { id: 'l2', src: landscape('#e8d9c4', '#b48a5a'), alt: 'Tundra at dusk', title: 'Tundra at dusk' },
];

function GestureLightbox() {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  return (
    <>
      {!open && <button type="button" onClick={() => setOpen(true)}>Open</button>}
      <GalleryLightbox open={open} onClose={() => setOpen(false)} images={LANDSCAPES} currentIndex={index} onIndexChange={setIndex} />
    </>
  );
}

/**
 * The lightbox is always dark, and leaving zoom is as easy as entering it: click (not drag) the zoomed photo,
 * double-click, double-tap, pinch back out on a trackpad or with fingers, or press Esc. Swipe down closes on touch.
 */
export const LightboxZoomGestures: Story = {
  render: () => <GestureLightbox />,
  parameters: { layout: 'fullscreen' },
  play: async () => {
    const dialog = await waitFor(() => {
      const found = document.body.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
      expect(found).toBeTruthy();
      return found!;
    });
    expect(dialog.classList.contains('dark')).toBe(true);

    const stage = () => dialog.querySelector<HTMLElement>('.cursor-zoom-in, .cursor-zoom-out')!;
    const zoomed = () => stage().classList.contains('cursor-zoom-out');

    // Click in, click out.
    await userEvent.click(stage());
    await waitFor(() => expect(zoomed()).toBe(true));
    await userEvent.click(stage());
    await waitFor(() => expect(zoomed()).toBe(false));

    // A double-click toggles once: in, then out.
    await userEvent.dblClick(stage());
    await waitFor(() => expect(zoomed()).toBe(true));
    await userEvent.dblClick(stage());
    await waitFor(() => expect(zoomed()).toBe(false));

    // Trackpad pinch (ctrl + wheel) opens the zoom and pinching back out lands on fit, without zooming the page.
    const rect = stage().getBoundingClientRect();
    const pinch = (deltaY: number) => {
      const event = new WheelEvent('wheel', {
        deltaY,
        ctrlKey: true,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true,
        cancelable: true,
      });
      stage().dispatchEvent(event);
      return event;
    };
    for (let i = 0; i < 6; i++) expect(pinch(-15).defaultPrevented).toBe(true);
    await waitFor(() => expect(zoomed()).toBe(true));
    for (let i = 0; i < 20; i++) pinch(15);
    await waitFor(() => expect(zoomed()).toBe(false));
  },
};

/**
 * Safety (complex-components plan, step 4): with focus on the carousel's "Next" button one arrow press moves one
 * slide (the carousel and the gallery's page-wide listener both moved it, two slides a press), and arrows typed in a
 * field elsewhere on the page move the caret, not the gallery.
 */
export const KeyboardSafety: Story = {
  render: () => (
    <div className="w-[820px] space-y-3">
      <input aria-label="Search the page" defaultValue="lisbon" className="w-full rounded border px-2 py-1" />
      <Gallery images={IMAGES} previewMode="carousel" showControls showCounter enableKeyboard aspectRatio={16 / 9} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText('1 / 6')).toBeInTheDocument());

    await userEvent.click(canvas.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(canvas.getByText('2 / 6')).toBeInTheDocument());

    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(canvas.getByText('3 / 6')).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(canvas.queryByText('4 / 6')).not.toBeInTheDocument();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(canvas.getByText('2 / 6')).toBeInTheDocument());

    const search = canvas.getByRole('textbox', { name: 'Search the page' }) as HTMLInputElement;
    await userEvent.click(search);
    search.setSelectionRange(6, 6);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(search.selectionStart).toBe(4);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(canvas.getByText('2 / 6')).toBeInTheDocument();
  },
};

function LightboxKeysHost() {
  const [index, setIndex] = useState(0);
  return (
    <div className="space-y-3">
      <input aria-label="Page note" defaultValue="lisbon" className="w-80 rounded border px-2 py-1" />
      <p role="status">Photo {index + 1}</p>
      <GalleryLightbox open onClose={() => {}} images={IMAGES} currentIndex={index} onIndexChange={setIndex} title="Photos" />
    </div>
  );
}

/**
 * Safety (complex-components plan, step 4): the open lightbox moves one photo per arrow press, and leaves arrows
 * typed in a field elsewhere on the page and modified arrows alone (its page-wide listener used to take them all).
 */
export const LightboxKeyboardSafety: Story = {
  render: () => <LightboxKeysHost />,
  parameters: { layout: 'padded' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole('status');
    await waitFor(() => expect(within(document.body).getByRole('dialog', { name: 'Photos' })).toBeInTheDocument());

    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(status).toHaveTextContent('Photo 2'));
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(status).toHaveTextContent('Photo 1'));

    // A field outside the dialog (another widget, a form) keeps its arrows.
    const note = canvas.getByRole('textbox', { name: 'Page note' }) as HTMLInputElement;
    note.focus();
    note.setSelectionRange(6, 6);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowRight}');
    await expect(note.selectionStart).toBe(5);
    await expect(status).toHaveTextContent('Photo 1');

    // Modified arrows (browser history, text selection) are not slide keys.
    await userEvent.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(status).toHaveTextContent('Photo 1');
  },
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 3) ─────────────

/**
 * `GalleryCompact` keeps its counter true when the list changes under it: after paging to the 4th picture, a list
 * that starts with another picture opens at "1 / n", and a shorter list never shows a position past its end (the
 * counter only followed `select`, so it kept "4 / 2"). An empty list shows the placeholder, one picture no controls.
 */
export const CompactListChangeSafety: Story = {
  tags: ['contract'],
  render: () => {
    function Host() {
      const [images, setImages] = useState(IMAGES.slice(0, 5));
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setImages(IMAGES.slice(1, 6))}>
              Other list
            </button>
            <button type="button" onClick={() => setImages(IMAGES.slice(1, 3))}>
              Shorter list
            </button>
            <button type="button" onClick={() => setImages([IMAGES[0]!])}>
              One picture
            </button>
            <button type="button" onClick={() => setImages([])}>
              Empty
            </button>
          </div>
          <div style={{ width: 360 }}>
            <GalleryCompact images={images} showCounter aspectRatio="4/3" />
          </div>
        </div>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = await canvas.findByRole('button', { name: 'Next image' });
    for (let i = 0; i < 3; i++) {
      await userEvent.click(next);
      await waitFor(() => expect(canvas.getByText(`${i + 2} / 5`)).toBeInTheDocument());
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Other list' }));
    await waitFor(() => expect(canvas.getByText('1 / 5')).toBeInTheDocument());

    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: 'Next image' }));
    await waitFor(() => expect(canvas.getByText('4 / 5')).toBeInTheDocument());
    await userEvent.click(canvas.getByRole('button', { name: 'Shorter list' }));
    await waitFor(() => expect(canvas.getByText(/^[12] \/ 2$/)).toBeInTheDocument());

    await userEvent.click(canvas.getByRole('button', { name: 'One picture' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument());
    await userEvent.click(canvas.getByRole('button', { name: 'Empty' }));
    await waitFor(() => expect(canvas.queryByRole('img')).not.toBeInTheDocument());
  },
};
