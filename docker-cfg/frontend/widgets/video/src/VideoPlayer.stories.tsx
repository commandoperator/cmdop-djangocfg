import type { Meta, StoryObj } from '@storybook/react-vite'

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { PSEUDO_FULLSCREEN_ATTR } from './core/pseudoFullscreen'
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

/** Two WebVTT tracks drawn inline (no file, no network); English is on by default, the Captions button and the C key switch them. */
const vtt = (line: string) => `data:text/vtt;charset=utf-8,${encodeURIComponent(`WEBVTT\n\n00:00.000 --> 00:30.000\n${line}\n`)}`
export const Subtitles: Story = {
  args: {
    subtitles: [
      { src: vtt('A flower opens in the morning light.'), lang: 'en', label: 'English', default: true },
      { src: vtt('Цветок раскрывается в утреннем свете.'), lang: 'ru', label: 'Русский' },
    ],
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('track')).toHaveLength(2))
    const tracks = [...canvasElement.querySelectorAll('track')]
    await expect(tracks.map((t) => t.srclang)).toEqual(['en', 'ru'])
    await expect(tracks.find((t) => t.srclang === 'en')?.default).toBe(true)
  },
}

/**
 * A signed source about to expire (`expiresAt` inside the safety margin): once the first frame is in, Play asks the host for a fresh one
 * first (`onRefresh`), so the viewer never meets an expired link. A clip recorded in the browser, so no network; the host here hands the
 * same file back.
 */
function ExpiringHost({ onRefresh, ...props }: Omit<VideoPlayerProps, 'src'>) {
  const [expiresAt] = useState(() => Date.now())
  return (
    <Synthetic
      {...props}
      width={640}
      height={360}
      label="Signed"
      expiresAt={expiresAt}
      onRefresh={async (at) => (await onRefresh?.(at)) ?? { src: document.querySelector('video')!.currentSrc }}
    />
  )
}
export const ExpiringSource: Story = {
  args: { poster: undefined, onMedia: fn(), onRefresh: fn(async () => null) },
  render: (args) => <ExpiringHost {...args} />,
  play: async ({ canvasElement, args }) => {
    // `onMedia` comes with the first frame; before it the player leaves a source alone, however soon it expires.
    await waitFor(() => expect(args.onMedia).toHaveBeenCalled(), { timeout: 10000 })
    // The big centred button and the control bar's both say Play; either starts the film.
    const [play] = await within(canvasElement).findAllByRole('button', { name: 'Play' })
    await userEvent.click(play!)
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledWith(expect.any(Number)), { timeout: 5000 })
    // The fresh source plays, and is not asked for again.
    await waitFor(() => expect(canvasElement.querySelector('video')?.paused).toBe(false), { timeout: 5000 })
    await expect(args.onRefresh).toHaveBeenCalledTimes(1)
  },
}

/** The host's own fallback once the player gives up (`onFail`): here a plain link to the file instead of the error line. */
function GiveUpHost(props: Omit<VideoPlayerProps, 'onFail'> & { onFail?: (at: number) => void }) {
  const [failedAt, setFailedAt] = useState<number | null>(null)
  if (failedAt !== null) {
    return (
      <div role="status" style={{ padding: 24, border: '1px solid var(--border)', borderRadius: 12 }}>
        <p style={{ margin: 0 }}>This video does not play here.</p>
        <a href={MP4} target="_blank" rel="noreferrer">Open the video file</a>
      </div>
    )
  }
  return <VideoPlayer {...props} onFail={(at) => { props.onFail?.(at); setFailedAt(at) }} />
}

/** A source that never answers, and a host that offers another way when the tries are spent (`onFail`). */
export const GiveUp: Story = {
  args: { src: 'https://example.invalid/missing.mp4', poster: undefined, autoPlay: true, startTimeoutMs: 1500, onFail: fn() },
  render: (args) => <GiveUpHost {...args} />,
  play: async ({ canvasElement, args }) => {
    await within(canvasElement).findByRole('link', { name: 'Open the video file' }, { timeout: 8000 })
    await expect(args.onFail).toHaveBeenCalledTimes(1)
  },
}

/** Keys: with `hotkeys="document"` (the default) K starts and stops the film. A clip recorded in the browser, so no network. */
function KeyboardHost(props: Omit<VideoPlayerProps, 'src' | 'onMedia'>) {
  return <Synthetic {...props} width={640} height={360} label="Keys" />
}
export const Keyboard: Story = {
  args: { poster: undefined, onMedia: fn() },
  render: (args) => <KeyboardHost {...args} />,
  play: async ({ canvasElement }) => {
    const video = await waitFor(
      () => {
        const el = canvasElement.querySelector('video')
        if (!el || el.readyState < 1) throw new Error('no media yet')
        return el
      },
      { timeout: 10000 },
    )
    await expect(video.paused).toBe(true)
    await userEvent.keyboard('k')
    await waitFor(() => expect(video.paused).toBe(false), { timeout: 5000 })
    await userEvent.keyboard('k')
    await waitFor(() => expect(video.paused).toBe(true))
  },
}

/**
 * iPhone has no element fullscreen, so the skin pins itself to the viewport instead (pseudo-fullscreen): the page stops scrolling and
 * Escape or Back leaves. The story takes element fullscreen away the way iOS lacks it, for this story only.
 */
function WithoutElementFullscreen({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    // Own properties on this document shadow the prototype's; deleting them gives the browser's values back.
    const keys = ['fullscreenEnabled', 'webkitFullscreenEnabled']
    const proto = HTMLVideoElement.prototype as unknown as { webkitSetPresentationMode?: unknown }
    const had = 'webkitSetPresentationMode' in proto
    for (const key of keys) Object.defineProperty(document, key, { configurable: true, get: () => false })
    if (!had) proto.webkitSetPresentationMode = () => undefined
    setReady(true)
    return () => {
      for (const key of keys) delete (document as unknown as Record<string, unknown>)[key]
      if (!had) delete proto.webkitSetPresentationMode
    }
  }, [])
  return ready ? <>{children}</> : null
}
export const PseudoFullscreen: Story = {
  args: { poster: MP4_POSTER },
  render: (args) => (
    <WithoutElementFullscreen>
      <VideoPlayer {...args} />
    </WithoutElementFullscreen>
  ),
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole('button', { name: /fullscreen/i })
    await userEvent.click(button)
    await waitFor(() => expect(document.documentElement.hasAttribute(PSEUDO_FULLSCREEN_ATTR)).toBe(true))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(document.documentElement.hasAttribute(PSEUDO_FULLSCREEN_ATTR)).toBe(false))
  },
}
