import type { Meta, StoryObj } from '@storybook/react-vite'

import { useEffect, useState } from 'react'

import { syntheticClip } from './synthetic-clip'
import { VideoPlayer, type VideoPlayerProps } from './VideoPlayer'

// Public test media: MDN's CC0 sample clip, Mux's HLS test stream.
const MP4 = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'
const WEBM = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm'
// A poster drawn inline, so the story never depends on a remote image.
const MP4_POSTER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3a5f"/><stop offset="1" stop-color="#0f766e"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/><circle cx="980" cy="180" r="90" fill="#fde68a" opacity=".8"/><path d="M0 560 L320 380 L560 520 L820 340 L1280 600 L1280 720 L0 720Z" fill="#0b1f33" opacity=".7"/></svg>',
  )
const HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'

const meta = {
  title: 'Widgets/Video/Player',
  component: VideoPlayer,
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    docs: {
      description: {
        component:
          'A universal video player: Video.js v10 skin, HLS through hls.js or a plain file, quality, subtitles, picture-in-picture, iPhone fullscreen, and self-healing playback (long pause, expired source, stall, offline) with one centred status. Keys: Space/K play, ←/→ 5 s, ↑/↓ volume, M mute, F fullscreen, C captions, I picture-in-picture.',
      },
    },
  },
  args: { src: MP4, poster: MP4_POSTER },
  decorators: [(Story) => <div style={{ maxWidth: 880, margin: '0 auto' }}><Story /></div>],
} satisfies Meta<typeof VideoPlayer>;

export default meta
type Story = StoryObj<typeof meta>;

/** A plain mp4 file with a poster. */
export const File: Story = {}

/** HLS: quality from the playlist's ladder in the settings menu. */
export const Hls: Story = { args: { src: HLS, poster: undefined } }

/** Records a clip in the browser and plays it (no file in the repo, no network). */
function Synthetic({ width, height, label, ...props }: Omit<VideoPlayerProps, 'src'> & { width: number; height: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let url: string | null = null
    void syntheticClip({ width, height, label }).then((made) => setSrc((url = made)))
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [width, height, label])
  if (!src) return <p style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>Recording a {width}×{height} clip…</p>
  return <VideoPlayer {...props} src={src} kind="file" />
}

/** A vertical story clip (9:16). `aspect="auto"` (the default) reads its shape at the metadata: the box stays tall and narrow, centred, no black bars. */
export const VerticalStory: Story = {
  render: (args) => <Synthetic {...args} width={540} height={960} label="Story" />,
  args: { poster: undefined, maxHeight: '70dvh' },
}

/** The same clip in a phone viewport: the box fills the width up to the height limit. */
export const VerticalStoryPhone: Story = {
  ...VerticalStory,
  globals: { viewport: { value: 'iphone14', isRotated: false } },
}

/** A square clip next to the vertical one: each box takes its own shape. */
export const MixedShapes: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, alignItems: 'start' }}>
      <Synthetic {...args} width={540} height={960} label="9:16" />
      <Synthetic {...args} width={720} height={720} label="1:1" />
      <Synthetic {...args} width={960} height={540} label="16:9" />
    </div>
  ),
  args: { poster: undefined, maxHeight: '60dvh' },
}

/** A fixed shape the host knows in advance (`aspect="9/16"`): right before the first byte. */
export const FixedVertical: Story = {
  args: { src: MP4, poster: undefined, aspect: '9/16', maxHeight: '70dvh' },
}

/** Starts by itself; a browser that refuses sound gets a muted start. */
export const AutoPlayMuted: Story = { args: { src: MP4, poster: undefined, autoPlay: true, muted: true, loop: true } }

/** Starts at 0:03. */
export const StartAt: Story = { args: { startAt: 3 } }

/** Other heights of the same video give the settings menu a Quality row (here two encodings stand in for two heights). */
export const Renditions: Story = {
  args: {
    renditions: [
      { height: 720, url: MP4 },
      { height: 360, url: WEBM },
    ],
  },
}

/** A source that never answers: the start watchdog shows the error line with Retry. */
export const Failure: Story = {
  args: { src: 'https://example.invalid/missing.mp4', poster: undefined, autoPlay: true, startTimeoutMs: 1500 },
}

/** The player's own words in Russian (`locale="ru"`); the skin's control names follow the page language. */
export const Russian: Story = {
  args: { src: 'https://example.invalid/missing.mp4', poster: undefined, autoPlay: true, startTimeoutMs: 1500, locale: 'ru' },
}

export const Dark: Story = { globals: { theme: 'dark' } }

export const Phone: Story = { globals: { viewport: { value: 'iphone14', isRotated: false } } }
