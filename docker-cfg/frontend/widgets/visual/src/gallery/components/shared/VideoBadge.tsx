'use client'

import { Play } from 'lucide-react'
import { cn } from '@djangocfg/ui-core/lib'

/** `m:ss` (or `h:mm:ss`) for a length in seconds. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

/** The mark on a video tile: a play disc in the middle and the length in a corner. Decorative: the tile's own label says "video". */
export function VideoBadge({ duration, size = 'md', className }: { duration?: number; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={cn('pointer-events-none absolute inset-0', className)} aria-hidden="true">
      <span className="absolute inset-0 flex items-center justify-center">
        <span className={cn('flex items-center justify-center rounded-full bg-black/60 text-white', size === 'sm' ? 'size-6' : 'size-12')}>
          <Play className={cn('ml-0.5', size === 'sm' ? 'size-3' : 'size-6')} fill="currentColor" />
        </span>
      </span>
      {duration && size === 'md' ? (
        <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">
          {formatDuration(duration)}
        </span>
      ) : null}
    </span>
  )
}
