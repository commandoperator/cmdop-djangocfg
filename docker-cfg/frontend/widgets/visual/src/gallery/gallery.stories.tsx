import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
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

const CAT: GalleryMediaItem = { id: '1', src: 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?w=900', alt: 'Cat' };
const DOG: GalleryMediaItem = { id: '2', src: 'https://images.unsplash.com/photo-1546182990-dffeafbe841d?w=900', alt: 'Dog' };
const BIRDS: GalleryMediaItem = { id: '3', src: 'https://images.unsplash.com/photo-1444464666168-49d633b86797?w=900', alt: 'Birds' };
const MOUNTAINS: GalleryMediaItem = { id: '4', src: 'https://images.unsplash.com/photo-1551279880-03041531948f?w=900', alt: 'Mountains' };
const FOREST: GalleryMediaItem = { id: '5', src: 'https://images.unsplash.com/photo-1502082553048-f009c37129b9?w=900', alt: 'Forest' };
const FIELD: GalleryMediaItem = { id: '6', src: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=900', alt: 'Field' };

const IMAGES: GalleryMediaItem[] = [CAT, DOG, BIRDS, MOUNTAINS, FOREST, FIELD];

const MIXED: GalleryMediaItem[] = [
  CAT,
  {
    id: 'v1',
    type: 'video',
    src: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=900',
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
    src: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?w=900',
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
