# @djangocfg/widget-video

A universal video player for every site: Video.js v10 skin, HLS through hls.js, self-healing playback (a long pause,
an expired source, a stall, offline), quality, audio and subtitle choice, picture-in-picture, iPhone fullscreen.

**Status: ready for its first release** (still `private` in the manifest until the release flips it). Plan:
[`widgets/@dev/completed/video-player`](../@dev/completed/video-player/PLAN.md).

## Use

```css
/* the site's stylesheet, after the design system's */
@import "@djangocfg/widget-video/styles";
```

```tsx
import { VideoPlayer } from '@djangocfg/widget-video'

<VideoPlayer src="https://cdn.example.com/talk.m3u8" poster="/talk.jpg" />
<VideoPlayer src="/reel.mp4" aspect="9/16" autoPlay muted loop />
<VideoPlayer
  src={signedUrl}
  expiresAt={expiresAt}
  onRefresh={async (at) => ({ src: await api.freshUrl(id) })}
/>
```

An `.m3u8` source plays through hls.js (`kind` overrides the guess). On an iPhone, pages that use the pseudo-fullscreen
must not put a transform, filter or `contain` on the player's ancestors while `html[data-video-pseudo-fullscreen]` is set.

## Stories

```tsx
import { VideoStories } from '@djangocfg/widget-video'

<VideoStories clips={reels} open={open} index={i} onIndexChange={setI} onClose={() => setOpen(false)} />
```

Vertical clips (and photos, `kind: 'image'`) as stories: progress segments, tap right / left for next / previous,
hold to pause, swipe down to close, the next clip after the end (`loop` to go round). Keys: → / ←, Space, M, Esc.
Sound starts off and the choice stays across clips; the next clip is preloaded; a clip that cannot play moves on.

## Languages

The player's and the stories' own words come in 17 languages (`@djangocfg/widget-video/i18n`, schema `VideoCopy`):
the `locale` prop, else the `@djangocfg/i18n` provider, else English. `labels` overrides single words. The Video.js
skin's control names (Play, Mute, Captions, Quality) follow the page language through Video.js's own packs.

## Keys and a page with slides

`hotkeys="player"` makes the player's keys listen only while focus is inside it, so a lightbox's ← / → keep changing
slides (`widget-visual`'s gallery does this). `hotkeys="off"` turns them off.

## The pure core

`@djangocfg/widget-video/core` holds the rules, with no React and no DOM rendering, each module with tests:

| Module | What it decides |
|---|---|
| `recover` | the self-healing machine: `idle > reloading > resuming > idle`, bounded tries with backoff; the host gives a fresh source |
| `renditions`, `tracks`, `qualitySlot` | which quality, audio and subtitle option to select (BCP-47 matching) |
| `preferences` | what a viewer's player remembers: volume, mute, quality ceiling, data saver |
| `volumeSync` | puts the remembered volume on the element and reports only the viewer's own changes |
| `fullscreen`, `nativeFullscreen`, `pseudoFullscreen` | which fullscreen a press gets, iPhone's system player included |
| `start`, `position` | where a video starts, and where it really stands after a reload |
| `playlist`, `master` | a host's play-next list; an HLS master fix for muxed + alternate audio |

The package never fetches a backend: it takes URLs and callbacks.
