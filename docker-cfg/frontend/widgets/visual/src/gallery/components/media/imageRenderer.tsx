'use client'

import { createContext, useContext, type ReactNode } from 'react'

/** What the gallery asks a renderer to draw: one picture filling its box. */
export interface GalleryRenderImageProps {
  src: string
  alt: string
  /** `cover` fills the box (cards, grid, thumbnails); `contain` shows the whole picture (the lightbox). */
  fit: 'cover' | 'contain'
  /** The picture on screen first (the opened slide): load it eagerly. */
  priority: boolean
  /** Classes the gallery needs on the element (size and fit). Pass them on. */
  className: string
  /** Call both: the gallery shows its spinner until one of them fires. */
  onLoad: () => void
  onError: () => void
}

export type GalleryRenderImage = (props: GalleryRenderImageProps) => ReactNode

const GalleryImageRendererContext = createContext<GalleryRenderImage | null>(null)

/**
 * Draws every gallery picture inside it with the app's own image element, e.g. `next/image` in a Next.js app with
 * the optimizer on; the gallery itself never depends on Next.js. Without it the gallery draws a lazy `<img>`.
 *
 * ```tsx
 * <GalleryImageRenderer render={({ src, alt, fit, priority, className, onLoad, onError }) => (
 *   <Image src={src} alt={alt} fill priority={priority} className={className} onLoad={onLoad} onError={onError}
 *     sizes={fit === 'contain' ? '100vw' : '(max-width: 768px) 100vw, 33vw'} />
 * )}>
 *   <Gallery images={images} />
 * </GalleryImageRenderer>
 * ```
 */
export function GalleryImageRenderer({ render, children }: { render: GalleryRenderImage; children: ReactNode }) {
  return <GalleryImageRendererContext.Provider value={render}>{children}</GalleryImageRendererContext.Provider>
}

/** The app's renderer, or null for the gallery's own `<img>`. */
export function useGalleryImageRenderer(): GalleryRenderImage | null {
  return useContext(GalleryImageRendererContext)
}
