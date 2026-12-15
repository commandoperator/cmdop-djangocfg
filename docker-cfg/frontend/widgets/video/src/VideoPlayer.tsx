'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Video } from '@videojs/react/video'
import { HlsJsVideo } from '@videojs/react/media/hlsjs-video'
import type { HlsJsAdapter } from '@videojs/hlsjs-video'
import { I18nProvider } from '@videojs/react/i18n'

import { choiceOf, choices, optionValue, qualityOptions, srcFor, type Rendition } from './core/renditions'
import { recoverShown } from './core/recover'
import { startSeek } from './core/start'
import { playOrMute, startVolume, type VolumeMedia } from './core/volumeSync'
import type { MediaVolume } from './core/preferences'
import type { PlayerLabels } from './labels'
import { useVideoCopy } from './i18n'
import { isHlsUrl, ratioOf } from './source'
import { StageCenter, StageScope } from './stage/StageProvider'
import { ExtraSettings, QualitySlot } from './ui/extra-settings'
import { RecoverOverlay } from './ui/recover/RecoverOverlay'
import { useRecovery, type DiagReport, type RecoverMedia } from './ui/recover/useRecovery'
import { StatusOverlay, type PlayerState } from './ui/StatusOverlay'
import { skinLocale } from './ui/subtitleNaming'
import { HotkeyScopeContext, type HotkeyScope } from './ui/hotkeyScope'
import { HeightMenu } from './ui/videojs/ui/height-menu'
import { VideoPlayerRoot } from './ui/videojs/video/player'
import { VideoSkin } from './ui/videojs/video/skin'

/** How the source is played: `hls` through hls.js (native HLS where the browser has no MSE), `file` by the plain element. */
export type VideoSourceKind = 'auto' | 'hls' | 'file'

/** A fresh source for the same video (a signed URL that expired, a CDN that moved it). */
export interface FreshSource {
  src: string
  renditions?: readonly Rendition[]
}

export interface VideoPlayerProps {
  /** The video. An `.m3u8` URL plays as HLS unless `kind` says otherwise. */
  src: string
  kind?: VideoSourceKind
  /** Image before the first frame. */
  poster?: string
  /** Text tracks (WebVTT). HLS subtitles come from the playlist by themselves. */
  subtitles?: readonly { src: string; lang: string; label: string; default?: boolean }[]
  /** Other heights of the same file (`file` sources): two or more give the settings menu a Quality row. */
  renditions?: readonly Rendition[]
  /** The height to start at (`null`: the source's own). `onQuality` reports the viewer's pick. */
  quality?: number | null
  onQuality?: (quality: number | null) => void
  /** Seconds to start from. */
  startAt?: number
  /** Start by itself at the first metadata; a browser that refuses sound gets a muted start. */
  autoPlay?: boolean
  loop?: boolean
  /** The remembered sound, applied once per video; `onVolume` reports only the viewer's own changes. */
  volume?: number
  muted?: boolean
  onVolume?: (state: MediaVolume) => void
  /**
   * The box's shape. `auto` (default): the video's own, read at its metadata, so a vertical story clip stays vertical
   * (16/9 until then, or `width`/`height` when the host knows them). A CSS ratio (`'16/9'`, `'9/16'`) fixes it.
   */
  aspect?: 'auto' | string
  /** The source's size when the host knows it: the box has the right shape before the first byte. */
  width?: number
  height?: number
  /** The tallest the box may be (CSS length). A vertical video narrows to fit and is centred. Default `80dvh`. */
  maxHeight?: string
  /** A fresh source for `at` seconds after a long pause, an error or a stall. Absent: the same URL is loaded again. */
  onRefresh?: (at: number) => Promise<FreshSource | null>
  /** When the current source expires (epoch ms), so Play near the end of its life refreshes it first. */
  expiresAt?: number | null
  /** The tries are spent: the host may offer another way. Absent: the error line with Retry. */
  onFail?: (position: number) => void
  onEnded?: () => void
  /** The media element once it plays, `null` when it goes. */
  onMedia?: (media: HTMLMediaElement | null) => void
  /** Numbers and short words about pauses, stalls and recoveries; never a URL or an id. */
  onDiag?: DiagReport
  /** Where the keys listen: `document` (default, one player on the page), `player` (only with focus inside: a lightbox whose arrows change slides), `off`. */
  hotkeys?: HotkeyScope
  /** Rows the host adds first in the settings menu. */
  settings?: ReactNode
  labels?: Partial<PlayerLabels>
  /** The language of the player's own words (`ru`, `pt-BR`); absent: the `@djangocfg/i18n` provider, else English. */
  locale?: string
  className?: string
  /** No frame within this long after the source was set counts as a failed start. */
  startTimeoutMs?: number
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

const START_TIMEOUT_MS = 12_000
const START_LATE_MS = 25_000


/**
 * A universal video player: the Video.js v10 skin, HLS through hls.js or a plain file, quality, subtitles, picture-in-picture,
 * iPhone fullscreen, and self-healing playback (a long pause, an expired source, a stall, offline) with one centred status.
 */
export function VideoPlayer(props: VideoPlayerProps) {
  const { src, kind = 'auto', poster, subtitles, renditions, quality = null, startAt = 0, autoPlay = false, loop, aspect = 'auto', className, maxHeight = '80dvh' } = props
  const copy = useVideoCopy(props.locale)
  const labels = useMemo(() => ({ ...copy.player, ...props.labels }), [copy, props.labels])
  const hls = kind === 'hls' || (kind === 'auto' && isHlsUrl(src))

  const media = useRef<HTMLVideoElement | null>(null)
  const hlsMedia = useRef<HlsJsAdapter>(null)
  const el = (): HTMLVideoElement | null => (hls ? (hlsMedia.current as unknown as HTMLVideoElement | null) : media.current)

  const hinted = props.width && props.height ? props.width / props.height : null
  const [measured, setMeasured] = useState<number | null>(null)
  const ratio = aspect === 'auto' ? (measured ?? hinted ?? 16 / 9) : ratioOf(aspect)
  const [state, setState] = useState<PlayerState>('loading')
  const [attempt, setAttempt] = useState(0)
  const [refused, setRefused] = useState(false)
  const [fresh, setFresh] = useState<FreshSource | null>(null)
  const baseSrc = fresh?.src ?? src
  const baseRenditions = fresh ? fresh.renditions : renditions
  const list = useMemo(() => (hls ? [] : choices(baseRenditions, baseSrc)), [hls, baseRenditions, baseSrc])
  const [choice, setChoice] = useState<number | null>(quality)
  const playing = hls ? baseSrc : srcFor(list, baseSrc, choice)

  const resume = useRef<{ at: number; play: boolean; rate: number } | null>(null)
  const live = useRef(props)
  live.current = props
  const shown = useRef(false)
  const volumeStarted = useRef(false)
  const stopVolume = useRef<(() => void) | null>(null)
  const failed = useRef(false)

  useEffect(
    () => () => {
      stopVolume.current?.()
      live.current.onMedia?.(null)
    },
    [],
  )

  const rec = useRecovery({
    media: () => el() as unknown as RecoverMedia | null,
    started: () => shown.current,
    expiresAt: () => live.current.expiresAt ?? null,
    report: (name, p) => live.current.onDiag?.(name, p),
    onGiveUp: (at) => finalFail(at),
    refresh: async (at, _tryNo, wasPlaying) => {
      const next = live.current.onRefresh ? await live.current.onRefresh(at) : { src: baseSrc, renditions: baseRenditions }
      const element = el()
      if (!next || !element) return false
      resume.current = { at, play: wasPlaying, rate: element.playbackRate }
      failed.current = false
      setFresh(next)
      // The same URL does not reload by itself.
      if (next.src === baseSrc) element.load()
      return true
    },
  })

  const finalFail = (position: number) => {
    // A height the viewer chose that does not play goes back to the source's own file once, at the same second.
    if (playing !== baseSrc) {
      resume.current = { at: resume.current?.at ?? position, play: true, rate: resume.current?.rate ?? 1 }
      setChoice(null)
      return
    }
    if (failed.current) return
    failed.current = true
    setState('error')
    live.current.onFail?.(position)
  }

  const fail = (position: number) => {
    // A refresh in flight is the recovery's: its own watchdog judges it.
    if (rec.recovery.info.state !== 'idle') return
    finalFail(position)
  }

  // A new video or a Retry starts over; the watchdog fails a source that never shows a frame. A layout effect: it runs in the
  // commit, before the element can report anything, so a blob or a cached file that is ready at once is never reset to "loading"
  // after its `canplay`.
  useIsoLayoutEffect(() => {
    failed.current = false
    volumeStarted.current = false
    shown.current = false
    rec.reset()
    setFresh(null)
    setRefused(false)
    setState('loading')
    if (attempt > 0) el()?.load()
    else {
      // Already ready (an element kept across a re-render of the same source): take its state now.
      const ready = el()
      if (ready && ready.readyState >= 1) onLoadedMetadata(ready)
      if (ready && ready.readyState >= 3) onCanPlay(ready)
    }
    let late: number | undefined
    const timer = window.setTimeout(() => {
      const element = el()
      // Only a video asked to play is judged: a paused element with `preload="metadata"` may rightly stop at its metadata.
      if (!live.current.autoPlay || !element || element.readyState >= 3) return
      if (element.readyState >= 1) {
        late = window.setTimeout(() => {
          const again = el()
          if (live.current.autoPlay && again && again.readyState < 3) fail(0)
        }, START_LATE_MS)
        return
      }
      fail(0)
    }, live.current.startTimeoutMs ?? START_TIMEOUT_MS)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(late)
    }
  }, [src, attempt])

  const options = useMemo(() => qualityOptions(list, baseSrc, labels.auto), [list, baseSrc, labels.auto])
  const current = choice === null ? optionValue(null) : String(list.find((r) => r.url === playing)?.height ?? choice)
  const qualityMenu = options.length ? (
    <HeightMenu
      options={options}
      value={current}
      onValueChange={(value) => {
        const next = choiceOf(value)
        if (next === undefined || value === current) return
        const element = el()
        resume.current = { at: element?.currentTime ?? 0, play: element ? !element.paused : true, rate: element?.playbackRate ?? 1 }
        setChoice(next)
        live.current.onQuality?.(next)
      }}
    />
  ) : null

  const onLoadedMetadata = (element: HTMLVideoElement) => {
    if (element.videoWidth > 0 && element.videoHeight > 0) setMeasured(element.videoWidth / element.videoHeight)
    const back = resume.current
    resume.current = null
    if (back && volumeStarted.current) {
      // A quality switch or a refresh: the same second, speed and play state.
      if (back.at > 0) element.currentTime = back.at
      element.playbackRate = back.rate
      if (back.play) void playOrMute(element as unknown as VolumeMedia & { play(): Promise<void> }, rec.onPlayRejected)
      return
    }
    if (!volumeStarted.current) {
      volumeStarted.current = true
      stopVolume.current?.()
      const { volume, muted } = live.current
      stopVolume.current = startVolume(element as unknown as VolumeMedia, { volume, muted }, (change) => live.current.onVolume?.(change))
    }
    const to = startSeek(element.currentTime, startAt)
    if (to !== null) element.currentTime = to
    // A video nobody asked to play is ready once its metadata is in: with `preload="metadata"` the browser may never reach
    // `canplay` before Play, and "Loading" must not hang over a still, clickable picture.
    if (!live.current.autoPlay) setState((now) => (now === 'loading' ? 'playing' : now))
    if (live.current.autoPlay)
      void playOrMute(element as unknown as VolumeMedia & { play(): Promise<void> }, rec.onPlayRejected, () => live.current.onDiag?.('play_muted', {})).then(
        (ok) => ok || setRefused(true),
      )
  }

  const onCanPlay = (element: HTMLVideoElement) => {
    // A video that was judged failed (a slow start) but then plays is playing: the error line must not stay over it.
    failed.current = false
    const first = !shown.current
    shown.current = true
    if (first) {
      rec.recovery.resumed()
      live.current.onMedia?.(element)
    }
    setState((now) => (now === 'loading' || now === 'error' ? 'playing' : now))
  }

  const onError = (element: HTMLVideoElement) => {
    // After the first frame an error is the connection's (an expired URL, a dropped network): the recovery takes it.
    if (shown.current && rec.onError()) return
    fail(element.currentTime)
  }

  const common = {
    playsInline: true,
    loop,
    preload: 'metadata' as const,
    crossOrigin: subtitles?.length ? ('anonymous' as const) : undefined,
    onLoadedMetadata: (e: { currentTarget: HTMLVideoElement }) => onLoadedMetadata(e.currentTarget),
    onCanPlay: (e: { currentTarget: HTMLVideoElement }) => onCanPlay(e.currentTarget),
    onError: (e: { currentTarget: HTMLVideoElement }) => onError(e.currentTarget),
    onEnded: () => live.current.onEnded?.(),
    ...rec.bind,
  }

  const tracks = subtitles?.map((t) => <track key={t.src} kind="subtitles" src={t.src} srcLang={t.lang} label={t.label} default={t.default} />)
  const source = useMemo(() => ({ src: playing, type: 'application/vnd.apple.mpegurl' }), [playing])

  return (
    <StageScope>
      <HotkeyScopeContext.Provider value={props.hotkeys ?? 'document'}>
      <I18nProvider locale={skinLocale()}>
        <ExtraSettings.Provider value={props.settings ?? null}>
          <QualitySlot.Provider value={qualityMenu}>
            <VideoPlayerRoot>
              <VideoSkin
                poster={poster}
                starting={autoPlay && !refused && !recoverShown(rec.info)}
                className={className ?? 'w-full'}
                data-shape={ratio < 1 ? 'portrait' : ratio === 1 ? 'square' : 'landscape'}
                style={{
                  // The skin's root is `h-full`; a set height would beat the ratio (a grid row would stretch every box to the tallest).
                  height: 'auto',
                  aspectRatio: String(ratio),
                  maxHeight,
                  // A tall video narrows instead of overflowing: the width the height limit allows, centred.
                  maxWidth: `calc(${maxHeight} * ${ratio})`,
                  marginInline: 'auto',
                }}
              >
                {hls ? (
                  <HlsJsVideo mediaRef={hlsMedia} source={source} {...(common as object)}>
                    {tracks}
                  </HlsJsVideo>
                ) : (
                  <Video ref={media} src={playing} {...common}>
                    {tracks}
                  </Video>
                )}
                <StatusOverlay state={state} labels={labels} onRetry={() => setAttempt((a) => a + 1)} />
                <RecoverOverlay info={rec.info} label={labels.recovering} />
                <StageCenter />
              </VideoSkin>
            </VideoPlayerRoot>
          </QualitySlot.Provider>
        </ExtraSettings.Provider>
      </I18nProvider>
      </HotkeyScopeContext.Provider>
    </StageScope>
  )
}
