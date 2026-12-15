'use client';

import { createPlayer } from '@videojs/react';

import { videoPlayerFeatures } from '../fullscreen/feature';

/**
 * Our `VideoPlayer`: the library's video preset with the pseudo-fullscreen feature (`../fullscreen/feature.ts`). Every player of the
 * package uses it, never `VideoPlayer` from `@videojs/react/video`, or iPhone fullscreen falls back to iOS's native player.
 */
export const { Player: VideoPlayerRoot } = createPlayer({ features: videoPlayerFeatures, displayName: 'VideoPlayerRoot' });
