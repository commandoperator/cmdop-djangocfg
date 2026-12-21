import type { Meta, StoryObj } from '@storybook/react-vite'

import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { PlaylistList } from './ui/PlaylistList'
import { ListSubmenu } from './ui/videojs/ui/list-submenu'
import { VideoPlayer } from './VideoPlayer'

// Public test media: MDN's CC0 sample clip in two encodings, standing in for two heights.
const MP4 = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'
const WEBM = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm'
const vtt = (line: string) => `data:text/vtt;charset=utf-8,${encodeURIComponent(`WEBVTT\n\n00:00.000 --> 00:30.000\n${line}\n`)}`

const meta = {
  title: 'Widgets/Video/Menus',
  component: VideoPlayer,
  parameters: {
    layout: 'padded',
    a11y: { test: 'error' },
    docs: {
      description: {
        component:
          'The settings menu (gear): the host’s own rows first, then Quality (two or more heights), Speed and Captions (when there are tracks). Each entry opens a list; arrow keys, Enter and Escape are the menu’s.',
      },
    },
  },
  args: {
    src: MP4,
    renditions: [
      { height: 720, url: MP4 },
      { height: 360, url: WEBM },
    ],
    subtitles: [
      { src: vtt('A flower opens in the morning light.'), lang: 'en', label: 'English', default: true },
      { src: vtt('Цветок раскрывается в утреннем свете.'), lang: 'ru', label: 'Русский' },
    ],
  },
  decorators: [(Story) => <div style={{ maxWidth: 880, margin: '0 auto' }}><Story /></div>],
} satisfies Meta<typeof VideoPlayer>;

export default meta
type Story = StoryObj<typeof meta>;

async function openSettings(canvasElement: HTMLElement) {
  const gear = await within(canvasElement).findByRole('button', { name: /settings/i })
  await userEvent.click(gear)
  const page = within(document.body)
  // The menu takes clicks only once its opening transition ends (`pointer-events: none` until then).
  await waitFor(async () => {
    const [first] = await page.findAllByRole('menuitem')
    await expect(getComputedStyle(first!).pointerEvents).not.toBe('none')
  })
  return page
}

/** Opens an entry's list and waits until its rows take clicks, as above. */
async function openEntry(page: ReturnType<typeof within>, entry: HTMLElement) {
  await userEvent.click(entry)
  await waitFor(async () => {
    const [row] = await page.findAllByRole('menuitemradio')
    await expect(getComputedStyle(row!).pointerEvents).not.toBe('none')
  })
}

/** Quality, Speed and Captions in one menu: what a site with two heights and two subtitle languages shows. */
export const Settings: Story = {
  play: async ({ canvasElement }) => {
    const page = await openSettings(canvasElement)
    await page.findByRole('menuitem', { name: /quality/i })
    await page.findByRole('menuitem', { name: /speed/i })
    await page.findByRole('menuitem', { name: /captions/i })
  },
}

/** The Speed list: a pick changes the film's rate. */
export const Speed: Story = {
  play: async ({ canvasElement }) => {
    const page = await openSettings(canvasElement)
    await openEntry(page, await page.findByRole('menuitem', { name: /speed/i }))
    await userEvent.click(await page.findByRole('menuitemradio', { name: /1\.5/ }))
    const video = canvasElement.querySelector('video')
    await waitFor(() => expect(video?.playbackRate).toBe(1.5))
  },
}

/** No second height and no tracks: the menu keeps only what applies (Speed), never an empty Quality or Captions entry. */
export const OnlyWhatApplies: Story = {
  args: { renditions: undefined, subtitles: undefined },
  play: async ({ canvasElement }) => {
    const page = await openSettings(canvasElement)
    await page.findByRole('menuitem', { name: /speed/i })
    await expect(page.queryByRole('menuitem', { name: /quality/i })).toBeNull()
    await expect(page.queryByRole('menuitem', { name: /captions/i })).toBeNull()
  },
}

/** A row the host adds first (`settings`): here a choice of dubbing the engine cannot list; the pick is the host's to carry out. */
function HostRow({ onPick }: { onPick: (id: string) => void }) {
  const [picked, setPicked] = useState('original')
  const items = [
    { id: 'original', name: 'Original' },
    { id: 'dub-en', name: 'English dub' },
  ]
  return (
    <ListSubmenu icon={<span aria-hidden="true">♪</span>} title="Dubbing" value={items.find((i) => i.id === picked)?.name}>
      <PlaylistList
        items={items}
        selectedId={picked}
        onSelect={(id) => {
          setPicked(id)
          onPick(id)
        }}
      />
    </ListSubmenu>
  )
}
export const HostRows: Story = {
  args: { onQuality: fn() },
  render: (args) => {
    const onPick = (args as { onPick?: (id: string) => void }).onPick ?? (() => undefined)
    return <VideoPlayer {...args} settings={<HostRow onPick={onPick} />} />
  },
  play: async ({ canvasElement }) => {
    const page = await openSettings(canvasElement)
    const items = await page.findAllByRole('menuitem')
    await expect(items[0]).toHaveAccessibleName(/dubbing/i)
    await openEntry(page, items[0]!)
    await userEvent.click(await page.findByRole('menuitemradio', { name: /english dub/i }))
    await waitFor(() => expect(page.getByRole('menuitem', { name: /dubbing/i })).toHaveTextContent(/english dub/i))
  },
}

export const Dark: Story = {
  globals: { theme: 'dark' },
  play: Settings.play,
}
