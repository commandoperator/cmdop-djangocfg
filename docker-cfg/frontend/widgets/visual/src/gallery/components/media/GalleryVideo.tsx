'use client'

import { lazy, memo, Suspense } from 'react'
import { cn } from '@djangocfg/ui-core/lib'

import type { GalleryMediaItem } from '../../types'
import { normalizeImageUrl } from '../../utils'

// The player (Video.js skin, hls.js) loads only when a video is actually shown on the stage: a photo gallery never pulls it.
const VideoPlayer = lazy(() => import('@djangocfg/widget-video').then((module) => ({ default: module.VideoPlayer })))

export interface GalleryVideoProps {
  /** Video data */
  media: GalleryMediaItem
  /** Whether video should autoplay */
  autoPlay?: boolean
  /** Whether video should be muted by default */
  muted?: boolean
  /** Whether video should loop */
  loop?: boolean
  /** Kept for compatibility: the player always has its controls. */
  showControls?: boolean
  /** The tallest the player may be (CSS length); a vertical clip narrows to fit. */
  maxHeight?: string
  /** Where the player's keys listen: `player` inside a lightbox whose arrows change slides. */
  hotkeys?: 'document' | 'player' | 'off'
  /** Additional CSS class */
  className?: string
}

/**
 * GalleryVideo - the django-cfg video player for a gallery item: HLS or a file, the clip's own shape (a vertical reel stays
 * vertical), quality, subtitles, fullscreen and recovery. Loaded lazily.
 */
export const GalleryVideo = memo(function GalleryVideo({
  media,
  autoPlay = false,
  muted = false,
  loop = false,
  maxHeight = '80dvh',
  hotkeys = 'document',
  className,
}: GalleryVideoProps) {
  const poster = media.src ? normalizeImageUrl(media.src) : undefined
  return (
    <div className={cn('flex h-full w-full items-center justify-center', className)}>
      <Suspense
        fallback={
          poster ? (
            <img src={poster} alt={media.alt ?? ''} className="max-h-full max-w-full object-contain" style={{ maxHeight }} />
          ) : null
        }
      >
        <VideoPlayer
          key={media.id}
          src={media.videoSrc!}
          kind={media.videoType === 'application/vnd.apple.mpegurl' ? 'hls' : 'auto'}
          poster={poster}
          width={media.width}
          height={media.height}
          subtitles={media.subtitles}
          autoPlay={autoPlay}
          muted={muted || undefined}
          loop={loop}
          maxHeight={maxHeight}
          hotkeys={hotkeys}
          className="w-full"
        />
      </Suspense>
    </div>
  )
})
