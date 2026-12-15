/** @jsxImportSource react */

'use client';

import '../styles/video/base.css';
import type { ComponentProps, ReactNode } from 'react';

import { BufferingIndicator } from '../ui/buffering-indicator';
import { Container } from '../ui/container';
import { BigPlay } from '../ui/big-play';
import { Poster } from '../ui/poster';
import { Title } from '../ui/title';
import { cn } from '../lib/resolve-class-name';
import { EdgeParkHide } from '../../controls/EdgeParkHide';

import { VideoGestures } from './behaviors/gestures';
import { VideoHotkeys } from './behaviors/hotkeys';
import { useStageBusy } from '../../../stage/StageProvider';
import { VideoStatusIndicators } from './display/status-indicators';
import { DefaultVideoControls } from './layout/controls';

export interface VideoSkinProps extends Omit<NonNullable<ComponentProps<typeof Container>>, 'children'> {
  children?: ReactNode;
  /** Image shown before playback starts. */
  poster?: string;
  renderPoster?: NonNullable<ComponentProps<typeof Poster>>['renderImage'];
  renderThumbnail?: NonNullable<ComponentProps<typeof DefaultVideoControls>>['renderThumbnail'];
  /** The host is starting playback by itself (the viewer's Play press came before the player): no big Play button meanwhile. */
  starting?: boolean;
}

export function VideoSkin({ children, className, poster, renderPoster, renderThumbnail, starting = false, ...props }: VideoSkinProps = {}) {
  // One waiting indicator: while the stage shows its own ring (a status, the reconnect) the skin's buffering spinner steps aside.
  const stageBusy = useStageBusy();
  return (
    <Container
      className={cn('pointer-fine:not-data-controls-visible:cursor-none', className)}
      data-theme="default"
      data-preset="video"
      {...props}
    >
      {children}
      <Poster src={poster} renderImage={renderPoster} />
      <BigPlay hidden={starting} />
      {!stageBusy && <BufferingIndicator />}
      <Title />

      <DefaultVideoControls renderThumbnail={renderThumbnail} />

      <VideoHotkeys />
      <VideoGestures />
      <EdgeParkHide />
      <VideoStatusIndicators />
    </Container>
  );
}
