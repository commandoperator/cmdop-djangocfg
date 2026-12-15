/** @jsxImportSource react */

import { Hotkey } from '@videojs/react';

import { useHotkeyTarget } from '../../../hotkeyScope';

export interface PlaybackHotkeysProps {
  disabled?: boolean | undefined;
}

export function PlaybackHotkeys({ disabled = false }: PlaybackHotkeysProps = {}) {
  const scope = useHotkeyTarget();
  const off = disabled || scope.off;
  return (
    <>
      <Hotkey disabled={off} target={scope.target} keys="Space" action="togglePaused" />
      <Hotkey disabled={off} target={scope.target} keys="k" action="togglePaused" />
      <Hotkey disabled={off} target={scope.target} keys="m" action="toggleMuted" />
      <Hotkey disabled={off} target={scope.target} keys="ArrowRight" action="seekStep" />
      <Hotkey disabled={off} target={scope.target} keys="ArrowLeft" action="seekStep" />
      <Hotkey disabled={off} target={scope.target} keys="l" action="seekStep" />
      <Hotkey disabled={off} target={scope.target} keys="j" action="seekStep" />
      <Hotkey disabled={off} target={scope.target} keys="ArrowUp" action="volumeStep" />
      <Hotkey disabled={off} target={scope.target} keys="ArrowDown" action="volumeStep" />
      <Hotkey disabled={off} target={scope.target} keys="0-9" action="seekToPercent" />
      <Hotkey disabled={off} target={scope.target} keys="Home" action="seekToPercent" value={0} />
      <Hotkey disabled={off} target={scope.target} keys="End" action="seekToPercent" value={100} />
      <Hotkey disabled={off} target={scope.target} keys=">" action="speedUp" />
      <Hotkey disabled={off} target={scope.target} keys="<" action="speedDown" />
    </>
  );
}
