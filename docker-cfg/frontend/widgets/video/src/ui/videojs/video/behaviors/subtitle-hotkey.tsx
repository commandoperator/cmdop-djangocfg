/** @jsxImportSource react */

'use client';

import { useEffect, useRef } from 'react';
import { useHotkey, usePlayer } from '@videojs/react';
import { selectTextTrack } from '@videojs/core/dom';

import { subtitleToTurnOn, type MenuSubtitle } from '../../../../core/tracks';
import { pageLocale, useSubtitleNaming } from '../../../subtitleNaming';
import { useHotkeyTarget } from '../../../hotkeyScope';

const isSubtitle = (t: { kind: string }) => t.kind === 'captions' || t.kind === 'subtitles';

/**
 * `c`: switches captions off when one shows, else on. The library's own toggle would take the first track of the list, which may be a
 * forced or hard-of-hearing one, so the track to turn on is chosen by `subtitleToTurnOn`: the one last shown, else the best for the
 * page language. The status line and the live-region announcement follow the player state, so they say the same as for the button.
 */
export function SubtitleHotkey({ disabled = false }: { disabled?: boolean | undefined }) {
  const scope = useHotkeyTarget();
  const store = usePlayer();
  const { variantOf } = useSubtitleNaming();
  const list = usePlayer(selectTextTrack)?.textTrackList;
  const last = useRef<string | null>(null);
  const showing = list?.find((t) => isSubtitle(t) && t.mode === 'showing')?.id;
  useEffect(() => {
    if (showing) last.current = showing;
  }, [showing]);

  useHotkey({
    keys: 'c',
    target: scope.target,
    action: 'toggleSubtitles',
    disabled: disabled || scope.off,
    onActivate: () => {
      const text = selectTextTrack(store.state);
      if (!text) return;
      if (text.subtitlesShowing) {
        text.toggleSubtitles();
        return;
      }
      const tracks: MenuSubtitle[] = text.textTrackList.filter(isSubtitle).map((t) => ({ id: t.id, language: t.language, variant: variantOf(t) }));
      const id = subtitleToTurnOn(tracks, last.current, pageLocale());
      if (id) text.selectSubtitlesTrack(id);
    },
  });
  return null;
}
