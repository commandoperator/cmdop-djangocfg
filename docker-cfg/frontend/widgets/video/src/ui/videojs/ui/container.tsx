/** @jsxImportSource react */

'use client';

import '../styles/base.css';
import '../styles/video/captions.css';
import '../styles/video/theme.css';
import '../styles/video/pseudo-fullscreen.css';
import { Container as ContainerPrimitive } from '@videojs/react';

import { FullscreenBridge } from '../../fullscreen/FullscreenPolicy';
import { usePseudoFullscreen } from '../fullscreen/usePseudoFullscreen';
import { cn } from '../lib/resolve-class-name';

export interface ContainerProps extends Omit<ContainerPrimitive.Props, 'children'> {
  children?: ContainerPrimitive.Props['children'];
}

export function Container({ children, className, ...props }: ContainerProps) {
  // iPhone fullscreen is ours (see ../fullscreen): the attribute pins this box to the viewport (styles/video/pseudo-fullscreen.css).
  const pseudoFullscreen = usePseudoFullscreen();
  return (
    <ContainerPrimitive
      data-pseudo-fullscreen={pseudoFullscreen ? '' : undefined}
      className={cn(
        'media-skin',
        'relative isolate block h-full w-full overflow-clip rounded-media-player bg-media-background @container/media-root',
        '[--spacing:var(--media-spacing)] font-media text-media leading-normal subpixel-antialiased',
        'outline-2 -outline-offset-4 outline-transparent transition-[outline-offset,outline-color] duration-media-fast ease-out',
        'focus-visible:outline-media-ring focus-visible:outline-offset-2',
        'after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit]',
        'after:border after:border-(--media-frame-border) [&:fullscreen]:after:hidden',
        className
      )}
      {...props}
    >
      {children}
      {/* The host's device policy (iPhone system player, Android landscape), the hand-back after it, and the rotate pill. */}
      <FullscreenBridge />
    </ContainerPrimitive>
  );
}
