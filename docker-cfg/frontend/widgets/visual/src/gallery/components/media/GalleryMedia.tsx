'use client'

import { memo } from 'react'
import { GalleryImage as GalleryImageComponent } from './GalleryImage'
import { GalleryVideo } from './GalleryVideo'
import { VideoBadge } from '../shared/VideoBadge'
import type { GalleryMediaItem } from '../../types'

export interface GalleryMediaProps {
  /** Media data */
  media: GalleryMediaItem
  /** Whether to show loading skeleton */
  showLoading?: boolean
  /** On load callback */
  onLoad?: () => void
  /** On error callback */
  onError?: () => void
  /** On click callback */
  onClick?: () => void
  /** Priority loading (images only) */
  priority?: boolean
  /** Autoplay video */
  autoPlay?: boolean
  /** Object fit mode: cover for thumbnails/grid, contain for lightbox */
  objectFit?: 'cover' | 'contain'
  /**
   * `preview` (default): a video shows its poster with a play mark and its length (a card, a carousel slide; the player is
   * not loaded). `stage`: the player itself (the lightbox).
   */
  mode?: 'preview' | 'stage'
  /** Stage only: the tallest the player may be. */
  maxHeight?: string
  /** Stage only: where the player's keys listen. */
  hotkeys?: 'document' | 'player' | 'off'
  /** Additional CSS class */
  className?: string
}

/**
 * GalleryMedia - Renders image or video based on media type
 */
export const GalleryMedia = memo(function GalleryMedia({
  media,
  showLoading = true,
  onLoad,
  onError,
  onClick,
  priority = false,
  autoPlay = false,
  objectFit = 'cover',
  mode = 'preview',
  maxHeight,
  hotkeys,
  className,
}: GalleryMediaProps) {
  const isVideo = media.type === 'video' && media.videoSrc

  if (isVideo && mode === 'stage') {
    return <GalleryVideo media={media} autoPlay={autoPlay} maxHeight={maxHeight} hotkeys={hotkeys} className={className} />
  }

  if (isVideo) {
    return (
      <div className={className ? `relative ${className}` : 'relative h-full w-full'}>
        <GalleryImageComponent
          image={media}
          showLoading={showLoading}
          onLoad={onLoad}
          onError={onError}
          onClick={onClick}
          priority={priority}
          objectFit={objectFit}
          className="h-full w-full"
        />
        <VideoBadge duration={media.duration} />
      </div>
    )
  }

  return (
    <GalleryImageComponent
      image={media}
      showLoading={showLoading}
      onLoad={onLoad}
      onError={onError}
      onClick={onClick}
      priority={priority}
      objectFit={objectFit}
      className={className}
    />
  )
})
