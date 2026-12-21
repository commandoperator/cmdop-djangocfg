import type { Meta, StoryObj } from '@storybook/react-vite'

import { useEffect, useRef, useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { syntheticClip } from './synthetic-clip'
import { VideoPlayer, type VideoPlayerProps } from './VideoPlayer'

const meta = {
  title: 'Widgets/Video/Recovery',
  component: VideoPlayer,
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    docs: {
      description: {
        component:
          'A break after the film has started. The player shows one centred "Reconnecting…", asks the host for a fresh source (`onRefresh`) and goes on from the same second. The break is a real media error: the clip is fed through a MediaSource that reports a decode error on cue.',
      },
    },
  },
  args: { src: '', autoPlay: true, muted: true, onRefresh: fn(), onFail: fn() },
  decorators: [(Story) => <div style={{ maxWidth: 640, margin: '0 auto' }}><Story /></div>],
} satisfies Meta<typeof VideoPlayer>;

export default meta
type Story = StoryObj<typeof meta>;

interface BreakableClip {
  /** Plays the clip until `break()`. */
  url: string
  /** The same clip as a plain file: what the host hands back. */
  freshUrl: string
  /** The element gets a decode error now, as from a corrupt or cut stream. */
  break(): void
}

const CODEC = 'video/webm;codecs=vp9'

/** A clip recorded in the browser, served by a MediaSource that can fail on cue; `null` where the browser cannot do either. */
async function breakableClip(): Promise<BreakableClip | null> {
  if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(CODEC)) return null
  const freshUrl = await syntheticClip({ width: 640, height: 360, label: 'Clip' })
  if (!freshUrl) return null
  const data = await (await fetch(freshUrl)).arrayBuffer()
  const source = new MediaSource()
  source.addEventListener('sourceopen', () => source.addSourceBuffer(CODEC).appendBuffer(data), { once: true })
  return {
    url: URL.createObjectURL(source),
    freshUrl,
    break: () => {
      if (source.readyState === 'open') source.endOfStream('decode')
    },
  }
}

/** Says the browser is offline, or gives the real value back, with the event the browser would send. */
function setOffline(offline: boolean) {
  if (offline) Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  else delete (navigator as unknown as Record<string, unknown>).onLine
  window.dispatchEvent(new Event(offline ? 'offline' : 'online'))
}

function Breakable({ withOffline = false, ...props }: Omit<VideoPlayerProps, 'src'> & { withOffline?: boolean }) {
  const [clip, setClip] = useState<BreakableClip | null | undefined>(undefined)
  const [offline, setOfflineState] = useState(false)
  const wentOffline = useRef(false)
  useEffect(() => {
    let gone = false
    let made: BreakableClip | null = null
    const drop = () => {
      if (!made) return
      URL.revokeObjectURL(made.url)
      URL.revokeObjectURL(made.freshUrl)
    }
    void breakableClip().then((next) => {
      made = next
      if (gone) drop()
      else setClip(next)
    })
    return () => {
      gone = true
      drop()
      if (wentOffline.current) setOffline(false)
    }
  }, [])
  if (clip === undefined) return <p>Recording a clip…</p>
  if (clip === null) return <p>This browser cannot record or feed the test clip.</p>

  const toggle = (next: boolean) => {
    wentOffline.current = next
    setOfflineState(next)
    setOffline(next)
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <VideoPlayer
        {...props}
        src={clip.url}
        kind="file"
        onRefresh={async (at) => {
          void props.onRefresh?.(at)
          // A host asks its server for a new link; the pause keeps the "Reconnecting…" line on screen long enough to see.
          await new Promise((resolve) => setTimeout(resolve, 600))
          return { src: clip.freshUrl }
        }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        {withOffline && (
          <button type="button" onClick={() => toggle(!offline)}>
            {offline ? 'Back online' : 'Go offline'}
          </button>
        )}
        <button type="button" onClick={clip.break}>Break the stream</button>
      </div>
    </div>
  )
}

/** Waits until the film has really played for a moment, so the break comes in the middle and not at the start. */
async function playingVideo(canvasElement: HTMLElement) {
  return waitFor(
    () => {
      const video = canvasElement.querySelector('video')
      if (!video || video.paused || video.currentTime < 0.7) throw new Error('not playing yet')
      return video
    },
    { timeout: 10_000 },
  )
}

/** Where the film stood each time it began to play again: read at `playing`, since a film restarted from 0 would soon pass the second too. */
function watchRestarts(video: HTMLVideoElement): number[] {
  const at: number[] = []
  video.addEventListener('playing', () => at.push(video.currentTime))
  return at
}

/** The film plays again from the second it broke at, on the fresh source, with no message left over it. */
async function expectResumed(canvasElement: HTMLElement, brokenUrl: string, brokeAt: number, restarts: number[]) {
  await waitFor(
    () => {
      const video = canvasElement.querySelector('video')!
      expect(video.currentSrc).not.toBe(brokenUrl)
      expect(video.error).toBeNull()
      expect(video.paused).toBe(false)
      expect(video.currentTime).toBeGreaterThan(brokeAt)
    },
    { timeout: 6000 },
  )
  await expect(restarts[0]).toBeGreaterThanOrEqual(brokeAt - 0.1)
  await waitFor(() => expect(within(canvasElement).queryByText('Reconnecting…')).toBeNull())
}

/** The stream breaks in the middle: "Reconnecting…", one request for a fresh source, and the film goes on from the same second. */
export const BreaksMidway: Story = {
  render: ({ src: _src, ...args }) => <Breakable {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const video = await playingVideo(canvasElement)
    const brokenUrl = video.currentSrc
    const restarts = watchRestarts(video)
    await userEvent.click(canvas.getByRole('button', { name: 'Break the stream' }))
    await canvas.findAllByText('Reconnecting…')
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1))
    const at = (args.onRefresh as ReturnType<typeof fn>).mock.calls[0]![0] as number
    await expect(at).toBeGreaterThanOrEqual(0.5)
    await expectResumed(canvasElement, brokenUrl, at, restarts)
    await expect(args.onFail).not.toHaveBeenCalled()
  },
}

/** The stream breaks while the browser is offline: the player waits and spends no try, then goes on by itself once the network is back. */
export const BreaksOffline: Story = {
  render: ({ src: _src, ...args }) => <Breakable {...args} withOffline />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const video = await playingVideo(canvasElement)
    const brokenUrl = video.currentSrc
    const restarts = watchRestarts(video)
    await userEvent.click(canvas.getByRole('button', { name: 'Go offline' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Break the stream' }))
    await canvas.findAllByText('Reconnecting…')
    // Online, the first try starts at once; offline nothing is asked for.
    await new Promise((resolve) => setTimeout(resolve, 700))
    await expect(args.onRefresh).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Back online' }))
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1))
    const at = (args.onRefresh as ReturnType<typeof fn>).mock.calls[0]![0] as number
    await expectResumed(canvasElement, brokenUrl, at, restarts)
    await expect(args.onFail).not.toHaveBeenCalled()
  },
}
