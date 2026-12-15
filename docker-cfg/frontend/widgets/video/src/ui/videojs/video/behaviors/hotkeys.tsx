/** @jsxImportSource react */

import { Hotkey } from '@videojs/react';

import { useHotkeyTarget } from '../../../hotkeyScope';

import { PlaybackHotkeys } from './playback-hotkeys';
import { SubtitleHotkey } from './subtitle-hotkey';

export interface VideoHotkeysProps {
  disabled?: boolean | undefined;
}

export function VideoHotkeys({ disabled = false }: VideoHotkeysProps = {}) {
  const scope = useHotkeyTarget();
  const off = disabled || scope.off;
  return (
    <>
      <PlaybackHotkeys disabled={off} />
      <Hotkey disabled={off} target={scope.target} keys="f" action="toggleFullscreen" />
      <SubtitleHotkey disabled={off} />
      <Hotkey disabled={off} target={scope.target} keys="i" action="togglePictureInPicture" />
    </>
  );
}
