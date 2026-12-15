/** @jsxImportSource react */

'use client';

import { PlayButton as PlayButtonPrimitive } from '@videojs/react';
import { PlayIcon } from '@videojs/react/icons';

/**
 * The first-play cue: a large round button over the poster that disappears once playback has started. `hidden` while the host is already
 * starting the film (the viewer pressed Play before the player existed): a second Play to press would be a lie.
 */
export function BigPlay({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;
  return (
    <PlayButtonPrimitive
      render={<button type="button" />}
      className="layer-media absolute inset-0 z-10 m-auto grid size-20 place-items-center rounded-full bg-white/90 text-black shadow-xl backdrop-blur-md transition-transform hover:scale-105 data-started:hidden"
    >
      <PlayIcon className="size-9 translate-x-0.5" />
    </PlayButtonPrimitive>
  );
}
