'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { fill, useVideoCopy } from '../i18n'
import { en } from '../i18n/locales/en'
import { holdOrTap, nextStep, segmentFill, swipedDown, type StoryStep } from './storiesModel'
import './video-stories.css'

/** One clip of a stories set: a vertical video, or a photo shown for a few seconds. */
export interface StoryClip {
  id: string
  /** The video, or the image when `kind` is `image`. */
  src: string
  kind?: 'video' | 'image'
  /** Image before the video's first frame (and the photo's alt source). */
  poster?: string
  /** Shown at the top under the segments, e.g. the author or the place. */
  title?: string
  /** Shown over the bottom of the picture. */
  caption?: ReactNode
  /** Alt text for a photo. */
  alt?: string
  /** Seconds a photo stays (default 5); for a video, its length when the file does not say (a browser-recorded WebM reads as infinite). */
  seconds?: number
}

export interface StoriesLabels {
  /** The dialog's name. */
  title: string
  close: string
  mute: string
  unmute: string
  pause: string
  play: string
  previous: string
  next: string
  /** "2 of 7": `{{current}}` and `{{total}}` are replaced. */
  position: string
  failed: string
}

/** English, from the bundled dictionary. */
export const DEFAULT_STORIES_LABELS: StoriesLabels = en.stories

export interface VideoStoriesProps {
  clips: readonly StoryClip[]
  open: boolean
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
  /** Start with sound (a browser may refuse it: then the clip plays muted and the button says so). Default: muted, like every stories feed. */
  sound?: boolean
  /** The last clip's end goes back to the first instead of closing. */
  loop?: boolean
  labels?: Partial<StoriesLabels>
  /** The language (`ru`, `pt-BR`); absent: the `@djangocfg/i18n` provider, else English. */
  locale?: string
}

const PHOTO_SECONDS = 5
/** A clip that cannot play moves on after this long, so the set never stops on an error. */
const FAILED_SKIP_MS = 2500

/**
 * Vertical clips as stories: full-height 9:16 viewer, progress segments on top, tap right / left for the next / previous clip,
 * hold to pause, swipe down to close, the next clip after the end. Keys: → / ←, Space pause, M sound, Esc close.
 * The sound choice stays across clips; the next clip is preloaded.
 */
export function VideoStories({ clips, open, index, onIndexChange, onClose, sound = false, loop = false, labels: given, locale }: VideoStoriesProps) {
  const copy = useVideoCopy(locale)
  const labels = { ...copy.stories, ...given }
  const clip = clips[index]
  const total = clips.length
  const video = useRef<HTMLVideoElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const [muted, setMuted] = useState(!sound)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const [failed, setFailed] = useState(false)
  // A vertical clip fills the frame (stories apps crop the edges, never band it); a wide one is shown whole.
  const [cover, setCover] = useState(false)
  const [mounted, setMounted] = useState(false)
  const press = useRef<{ x: number; y: number; at: number } | null>(null)
  const held = useRef(false)

  useEffect(() => setMounted(true), [])

  const go = useCallback(
    (step: StoryStep) => {
      const to = nextStep(index, total, step, loop)
      if (to === 'close') onClose()
      else onIndexChange(to)
    },
    [index, total, loop, onClose, onIndexChange],
  )

  // A new clip starts from the beginning, playing.
  useEffect(() => {
    setProgress(0)
    setPaused(false)
    setFailed(false)
    setCover(false)
  }, [index, clip?.id])

  // A photo advances on its own timer; a video by its time (below).
  useEffect(() => {
    if (!open || !clip || clip.kind !== 'image' || paused) return
    const seconds = clip.seconds ?? PHOTO_SECONDS
    const started = performance.now() - progress * seconds * 1000
    let frame = 0
    const tick = () => {
      const p = Math.min(1, (performance.now() - started) / (seconds * 1000))
      setProgress(p)
      if (p >= 1) go('next')
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clip?.id, clip?.kind, paused])

  // Play / pause follows the state; a refused start with sound falls back to muted.
  useEffect(() => {
    const el = video.current
    if (!open || !el || clip?.kind === 'image') return
    if (paused) {
      el.pause()
      return
    }
    el.muted = muted
    const started = el.play()
    if (started && typeof started.catch === 'function')
      started.catch(() => {
        if (!el.muted) {
          el.muted = true
          setMuted(true)
          void el.play().catch(() => setPaused(true))
        } else setPaused(true)
      })
  }, [open, paused, muted, clip?.id, clip?.kind])

  // A clip that cannot play moves on.
  useEffect(() => {
    if (!failed) return
    const timer = window.setTimeout(() => go('next'), FAILED_SKIP_MS)
    return () => window.clearTimeout(timer)
  }, [failed, go])

  // Keys, scroll lock and focus while open. Keyed on `open` alone: keyed on
  // `go` too, every clip change ran the cleanup, which sent focus back to the
  // opener (scrolling the page to it) before pulling it into the dialog again.
  // The key handler reads the current `go` and `onClose` through a ref.
  const keyActions = useRef({ go, onClose })
  keyActions.current = { go, onClose }
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    document.documentElement.setAttribute('data-video-stories-open', '') // stops the page's scroll, video-stories.css
    const frame = requestAnimationFrame(() => dialog.current?.focus())
    const onKey = (event: KeyboardEvent) => {
      const { go, onClose } = keyActions.current
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') go('next')
      else if (event.key === 'ArrowLeft') go('previous')
      else if (event.key === ' ' || event.key === 'k') {
        // A focused button keeps its own Space.
        if (event.key === ' ' && (event.target as HTMLElement | null)?.closest('button')) return
        event.preventDefault()
        setPaused((p) => !p)
      } else if (event.key === 'm') setMuted((m) => !m)
      else return
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey)
      document.documentElement.removeAttribute('data-video-stories-open')
      before?.focus?.()
    }
  }, [open])

  if (!open || !clip || !mounted) return null
  const next = clips[nextStep(index, total, 'next', loop) as number] ?? null
  const position = fill(labels.position, { current: index + 1, total })

  const onPointerDown = (event: React.PointerEvent) => {
    // The bar's buttons keep their own clicks; the two step areas are part of the tap / hold surface.
    if ((event.target as HTMLElement).closest('.video-stories-actions')) return
    press.current = { x: event.clientX, y: event.clientY, at: performance.now() }
    held.current = false
    window.setTimeout(() => {
      if (press.current && holdOrTap(performance.now() - press.current.at) === 'hold') {
        held.current = true
        setPaused(true)
      }
    }, 260)
  }

  const onPointerUp = (event: React.PointerEvent) => {
    const start = press.current
    press.current = null
    if (!start) return
    if (held.current) {
      held.current = false
      setPaused(false)
      return
    }
    if (swipedDown(start.y, event.clientY, start.x, event.clientX)) {
      onClose()
      return
    }
    const box = event.currentTarget.getBoundingClientRect()
    go(event.clientX - box.left < box.width * 0.3 ? 'previous' : 'next')
  }

  const viewer = (
    <div className="video-stories" role="dialog" aria-modal="true" aria-label={labels.title} ref={dialog} tabIndex={-1}>
      <div className="video-stories-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className="video-stories-frame"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null
          if (held.current) setPaused(false)
          held.current = false
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        {clip.kind === 'image' ? (
          <img key={clip.id} className="video-stories-media" src={clip.src} alt={clip.alt ?? clip.title ?? ''} draggable={false} />
        ) : (
          <video
            key={clip.id}
            ref={video}
            className="video-stories-media"
            src={clip.src}
            poster={clip.poster}
            playsInline
            autoPlay
            muted={muted}
            preload="auto"
            onTimeUpdate={(event) => setProgress(segmentFill(event.currentTarget.currentTime, Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : (clip.seconds ?? 0)))}
            onEnded={() => go('next')}
            onError={() => setFailed(true)}
            onLoadedMetadata={(event) => {
              const { videoWidth: w, videoHeight: h } = event.currentTarget
              setCover(w > 0 && h > 0 && w / h < 0.75)
            }}
            style={{ objectFit: cover ? 'cover' : 'contain' }}
          />
        )}

        <div className="video-stories-top">
          <div className="video-stories-segments" role="progressbar" aria-label={position} aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + progress}>
            {clips.map((item, i) => (
              <span key={item.id} className="video-stories-segment">
                <span style={{ transform: `scaleX(${i < index ? 1 : i > index ? 0 : progress})` }} />
              </span>
            ))}
          </div>
          <div className="video-stories-bar">
            {clip.title ? <span className="video-stories-title">{clip.title}</span> : <span />}
            <span className="video-stories-actions">
              <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? labels.play : labels.pause}>
                {paused ? <PlayIcon /> : <PauseIcon />}
              </button>
              {clip.kind !== 'image' ? (
                <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? labels.unmute : labels.mute} aria-pressed={!muted}>
                  {muted ? <MutedIcon /> : <SoundIcon />}
                </button>
              ) : null}
              <button type="button" onClick={onClose} aria-label={labels.close}>
                <CloseIcon />
              </button>
            </span>
          </div>
        </div>

        {failed ? <p className="video-stories-failed" role="status">{labels.failed}</p> : null}
        {clip.caption ? <div className="video-stories-caption">{clip.caption}</div> : null}

        {/* Keyboard and screen-reader steps; a pointer tap on them is handled by the frame (tap / hold), so only a key press (detail 0) clicks here. */}
        <button type="button" className="video-stories-step" data-side="previous" onClick={(event) => event.detail === 0 && go('previous')} aria-label={labels.previous} disabled={index === 0 && !loop} />
        <button type="button" className="video-stories-step" data-side="next" onClick={(event) => event.detail === 0 && go('next')} aria-label={labels.next} />
      </div>
      {next && next.id !== clip.id && next.kind !== 'image' ? <video className="video-stories-preload" src={next.src} preload="auto" muted aria-hidden="true" tabIndex={-1} /> : null}
    </div>
  )

  return createPortal(viewer, document.body)
}

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const PlayIcon = () => <svg {...icon}><path d="M7 4v16l13-8z" fill="currentColor" /></svg>
const PauseIcon = () => <svg {...icon}><path d="M8 5v14M16 5v14" /></svg>
const SoundIcon = () => <svg {...icon}><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>
const MutedIcon = () => <svg {...icon}><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" /><path d="m22 9-6 6M16 9l6 6" /></svg>
const CloseIcon = () => <svg {...icon}><path d="M18 6 6 18M6 6l12 12" /></svg>
