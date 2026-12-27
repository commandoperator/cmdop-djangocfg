import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import { syntheticClip } from '../synthetic-clip'
import { VideoStories, type StoryClip } from './VideoStories'

const PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dd3fc"/><stop offset="1" stop-color="#f8fafc"/></linearGradient></defs><rect width="540" height="960" fill="url(#g)"/><path d="M0 700 L180 560 L320 650 L540 520 L540 960 L0 960Z" fill="#e2e8f0"/><circle cx="270" cy="470" r="38" fill="#334155"/></svg>',
  )

/** Three vertical clips recorded in the browser and one photo: no files, no network. */
function useClips(): StoryClip[] | null {
  const [clips, setClips] = useState<StoryClip[] | null>(null)
  useEffect(() => {
    let urls: string[] = []
    void Promise.all(['Arrival', 'The trail', 'At the top'].map((label) => syntheticClip({ width: 540, height: 960, seconds: 3, label }))).then((made) => {
      urls = made.filter((u): u is string => Boolean(u))
      setClips([
        { id: 'a', src: urls[0] ?? '', seconds: 3, title: 'Anna · Day 1', caption: 'We landed in the snow and went straight to the coast.' },
        { id: 'b', src: urls[1] ?? '', seconds: 3, title: 'Anna · Day 2', caption: 'Eleven kilometres along the cliffs.' },
        { id: 'photo', kind: 'image', src: PHOTO, alt: 'A snowy hill under a blue sky', title: 'Group photo', seconds: 4 },
        { id: 'c', src: urls[2] ?? '', seconds: 3, title: 'Marco · Day 3' },
      ])
    })
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [])
  return clips
}

function Feed({ startOpen = false, loop = false, locale }: { startOpen?: boolean; loop?: boolean; locale?: string }) {
  const clips = useClips()
  const [open, setOpen] = useState(startOpen)
  const [index, setIndex] = useState(0)
  if (!clips) return <p style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>Recording clips…</p>
  return (
    <>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {clips.map((clip, i) => (
          <button
            key={clip.id}
            type="button"
            onClick={() => {
              setIndex(i)
              setOpen(true)
            }}
            style={{
              width: 108,
              aspectRatio: '9 / 16',
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'linear-gradient(160deg, hsl(200 60% 35%), hsl(160 55% 20%))',
              color: '#fff',
              fontSize: 12,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'flex-end',
              padding: 8,
              textAlign: 'left',
            }}
          >
            {clip.title}
          </button>
        ))}
      </div>
      <VideoStories clips={clips} open={open} index={index} onIndexChange={setIndex} onClose={() => setOpen(false)} loop={loop} locale={locale} />
    </>
  )
}

const meta = {
  title: 'Widgets/Video/Stories',
  // No `component`: every story renders its own `Feed`, which owns the required props; nothing reads args.
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    docs: {
      description: {
        component:
          'Vertical clips (and photos) as stories: progress segments, tap right / left for next / previous, hold to pause, swipe down to close, the next clip after the end. Keys: → / ←, Space, M, Esc. Sound starts off, like every stories feed; the choice stays across clips.',
      },
    },
  },
} satisfies Meta<typeof VideoStories>;

export default meta
type Story = StoryObj<typeof meta>;

/** Reel cards; a card opens the stories at its clip. */
export const Feed_: Story = { name: 'Feed', render: () => <Feed /> }

/** Open on the first clip. */
export const Open: Story = { render: () => <Feed startOpen /> }

/** The last clip goes back to the first. */
export const Loop: Story = { render: () => <Feed startOpen loop /> }

export const Phone: Story = { render: () => <Feed startOpen />, globals: { viewport: { value: 'iphone14', isRotated: false } } }

/** The words in Russian (`locale="ru"`; a page under the `@djangocfg/i18n` provider gets its own language without the prop). */
export const Russian: Story = { render: () => <Feed startOpen locale="ru" /> }

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 3) ─────────────

const photos: StoryClip[] = [1, 2, 3].map((n) => ({
  id: `p${n}`,
  kind: 'image' as const,
  src: PHOTO,
  alt: `Photo ${n}`,
  title: `Photo ${n}`,
  seconds: 60,
}))
const focusLog = { openerFocus: 0 }

/**
 * Paging keeps focus in the viewer: each clip change ran the open effect's cleanup, which sent focus back to the
 * opener (scrolling the page to it) and then pulled it into the dialog again. The opener gets focus once, on close,
 * and the page stays locked while open.
 */
export const FocusSafety: StoryObj = {
  tags: ['contract'],
  beforeEach: () => {
    focusLog.openerFocus = 0
  },
  render: () => {
    function Host() {
      const [open, setOpen] = useState(false)
      const [index, setIndex] = useState(0)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)} onFocus={() => (focusLog.openerFocus += 1)}>
            Open stories
          </button>
          <VideoStories clips={photos} open={open} index={index} onIndexChange={setIndex} onClose={() => setOpen(false)} />
        </div>
      )
    }
    return <Host />
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const opener = within(canvasElement).getByRole('button', { name: 'Open stories' })
    await userEvent.click(opener)
    const dialog = await page.findByRole('dialog')
    await waitFor(() => expect(dialog).toHaveFocus())
    const before = focusLog.openerFocus
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(Math.floor(Number(page.getByRole('progressbar').getAttribute('aria-valuenow')))).toBe(1))
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(Math.floor(Number(page.getByRole('progressbar').getAttribute('aria-valuenow')))).toBe(2))
    await waitFor(() => expect(dialog).toHaveFocus())
    await expect(focusLog.openerFocus).toBe(before)
    await expect(getComputedStyle(document.body).overflowY).toBe('hidden')

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument())
    // Focus returns a tick after the dialog leaves the DOM.
    await waitFor(() => expect(opener).toHaveFocus())
    await expect(getComputedStyle(document.body).overflowY).not.toBe('hidden')
  },
}
