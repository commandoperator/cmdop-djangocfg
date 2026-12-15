'use client'

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@djangocfg/ui-core/lib'
import { useAppT } from '@djangocfg/i18n'
import { ImageOff } from 'lucide-react'
import type { GalleryImageProps } from '../../types'
import { normalizeImageUrl } from '../../utils'
import { ImageSpinner } from '../shared'
import { useGalleryImageRenderer } from './imageRenderer'

type Phase = 'loading' | 'loaded' | 'error'

/**
 * GalleryImage - one picture with a loading spinner and an error state.
 *
 * The picture is a real element, loaded once by the browser: a lazy `<img>` (eager with `priority`), or the app's
 * renderer from `GalleryImageRenderer` (e.g. `next/image`). `cover` fills the box (cards, grid, thumbnails),
 * `contain` shows the whole picture (lightbox).
 */
export const GalleryImage = memo(function GalleryImage({
  image,
  showLoading = true,
  onLoad,
  onError,
  onClick,
  priority = false,
  objectFit = 'cover',
  className,
}: GalleryImageProps) {
  const t = useAppT()
  const failedToLoadText = useMemo(() => t('tools.image.failedToLoad'), [t])
  const src = useMemo(() => normalizeImageUrl(image.src), [image.src])
  const alt = image.alt || 'Gallery image'
  const render = useGalleryImageRenderer()
  const [phase, setPhase] = useState<Phase>('loading')
  const element = useRef<HTMLImageElement>(null)

  // A new picture starts over; one the browser already has may have fired `load` before React listened.
  useEffect(() => {
    const img = element.current
    if (img?.complete) setPhase(img.naturalWidth > 0 ? 'loaded' : 'error')
    else setPhase('loading')
  }, [src])

  const loaded = useCallback(() => { setPhase('loaded'); onLoad?.() }, [onLoad])
  const failed = useCallback(() => { setPhase('error'); onError?.() }, [onError])

  if (phase === 'error') {
    return (
      <div className={cn('flex items-center justify-center bg-muted', className)}>
        <div className="text-center text-muted-foreground">
          <ImageOff className="w-12 h-12 mx-auto mb-2 opacity-50" />
          <p className="text-sm">{failedToLoadText}</p>
        </div>
      </div>
    )
  }

  const contain = objectFit === 'contain'
  const pictureClass = contain
    ? 'max-w-full max-h-full object-contain'
    : 'absolute inset-0 h-full w-full object-cover'
  const picture = render
    ? render({ src, alt, fit: contain ? 'contain' : 'cover', priority, className: pictureClass, onLoad: loaded, onError: failed })
    : (
      <img
        ref={element}
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        className={cn(pictureClass, 'transition-opacity duration-300', phase === 'loading' && 'opacity-0')}
        onLoad={loaded}
        onError={failed}
      />
    )

  return (
    <div
      className={cn(
        'relative w-full h-full bg-muted',
        contain && 'flex items-center justify-center',
        className
      )}
      onClick={onClick}
    >
      {picture}
      {phase === 'loading' && showLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <ImageSpinner size={contain ? 'lg' : 'md'} />
        </div>
      )}
    </div>
  )
})
