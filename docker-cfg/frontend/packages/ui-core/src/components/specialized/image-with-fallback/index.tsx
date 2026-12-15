/**
 * Image with fallback
 *
 * A plain `<img>` (no Next.js dependency) with a loading look and an icon or custom fallback when the image fails.
 * The browser loads the image once, through the rendered `<img>` itself, so `loading="lazy"`, `srcSet` and `sizes`
 * work as on any image. In a Next.js app with the optimizer on, use `next/image` instead.
 */

import { Car, ImageIcon, MapPin, Package, User } from 'lucide-react';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { cn } from '../../../lib/utils';

export interface ImageWithFallbackProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'onLoad' | 'onError'> {
  src?: string;
  alt?: string;
  className?: string;

  // Fallback options
  fallbackIcon?: 'car' | 'image' | 'user' | 'package' | 'location';
  fallbackContent?: React.ReactNode;
  /** While loading, the box shows a muted pulsing background (and the placeholder, if given). Default true. */
  showLoadingState?: boolean;

  // Loading placeholder, painted as the image's background until it loads
  placeholder?: string;
  blurDataURL?: string;

  // Callbacks, from the rendered <img>. The type still admits a DOM `Event` (the 2.1.x preloader passed one), so
  // existing handlers keep compiling; now every call carries the React event of the <img>.
  onLoad?: (event: Event | React.SyntheticEvent<HTMLImageElement>) => void;
  onError?: (event: Event | React.SyntheticEvent<HTMLImageElement>) => void;
  /** Called when a new `src` starts loading. */
  onLoadStart?: () => void;

  // Performance
  priority?: boolean;
  /** Accepted for next/image API parity; a plain <img> has nothing to optimize. */
  unoptimized?: boolean;
}

type Phase = 'loading' | 'loaded' | 'error';

const ICONS = { car: Car, user: User, package: Package, location: MapPin, image: ImageIcon } as const;

export const ImageWithFallback = forwardRef<HTMLImageElement, ImageWithFallbackProps>(({
  src,
  alt = '',
  className,
  fallbackIcon = 'image',
  fallbackContent,
  showLoadingState = true,
  placeholder,
  blurDataURL,
  onLoad,
  onError,
  onLoadStart,
  priority = false,
  unoptimized: _unoptimized = false,
  loading = priority ? 'eager' : 'lazy',
  decoding = 'async',
  style,
  ...imgProps
}, ref) => {
  const [phase, setPhase] = useState<Phase>('loading');
  const element = useRef<HTMLImageElement>(null);
  useImperativeHandle(ref, () => element.current as HTMLImageElement);

  const onLoadStartRef = useRef(onLoadStart);
  onLoadStartRef.current = onLoadStart;

  // A new source starts over. An image the browser already has (cache, or loaded before hydration) may have fired
  // `load` before React listened: read its state from the element instead of waiting for an event that never comes.
  useEffect(() => {
    if (!src) return;
    onLoadStartRef.current?.();
    const img = element.current;
    if (img?.complete) setPhase(img.naturalWidth > 0 ? 'loaded' : 'error');
    else setPhase('loading');
  }, [src]);

  const handleLoad = useCallback((event: React.SyntheticEvent<HTMLImageElement>) => {
    setPhase('loaded');
    onLoad?.(event);
  }, [onLoad]);

  const handleError = useCallback((event: React.SyntheticEvent<HTMLImageElement>) => {
    setPhase('error');
    onError?.(event);
  }, [onError]);

  if (!src || phase === 'error') {
    if (fallbackContent) {
      return <div className={cn('flex items-center justify-center', className)}>{fallbackContent}</div>;
    }
    const FallbackIcon = ICONS[fallbackIcon] ?? ImageIcon;
    return (
      <div
        className={cn('flex items-center justify-center bg-muted/30 text-muted-foreground/50 transition-colors duration-200', className)}
      >
        <FallbackIcon className="h-8 w-8" />
      </div>
    );
  }

  const loadingLook = showLoadingState && phase === 'loading';
  const backdrop = placeholder || blurDataURL;

  return (
    <img
      ref={element}
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      data-phase={phase}
      className={cn(
        'object-cover transition-opacity duration-300',
        loadingLook && 'animate-pulse bg-muted/20',
        className,
      )}
      style={loadingLook && backdrop
        ? { backgroundImage: `url("${backdrop}")`, backgroundSize: 'cover', backgroundPosition: 'center', ...style }
        : style}
      onLoad={handleLoad}
      onError={handleError}
      {...imgProps}
    />
  );
});

ImageWithFallback.displayName = 'ImageWithFallback';
