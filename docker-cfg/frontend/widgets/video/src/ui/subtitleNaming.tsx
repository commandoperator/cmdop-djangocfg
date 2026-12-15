'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { skinTag } from '../core/skinLocale';
import { subtitleTrackName, subtitleVariant, type SubtitleHints, type SubtitleVariant, type TrackInfo } from '../core/tracks';
import type { PlayerLabels } from '../labels';

/** The page language, as the audio menu reads it. */
export const pageLocale = (): string => (typeof document !== 'undefined' && document.documentElement.lang) || 'en';

/** The locale the Video.js skin's own words are translated to (the page's, spelled as its packs spell it). */
export const skinLocale = (): string => skinTag(pageLocale());

/** A native text track as the Video.js menus see it. */
export interface NativeText {
  label?: string;
  language?: string;
}

export interface SubtitleNaming {
  /** The variant of a menu track, found among the engine's renditions (the playlist is the truth, never the name's wording). */
  variantOf(track: NativeText): SubtitleVariant;
  /** The menu name: language in the page's language, then the variant. */
  nameOf(track: NativeText): string;
}

const EMPTY: SubtitleNaming = {
  variantOf: () => 'full',
  nameOf: (t) => t.label || t.language || '?',
};

const Naming = createContext<SubtitleNaming>(EMPTY);

export const useSubtitleNaming = (): SubtitleNaming => useContext(Naming);

interface Props {
  /** The engine's subtitle renditions; native text tracks carry their name and language, which is how they are matched. */
  tracks: readonly TrackInfo[];
  hints?: SubtitleHints | undefined;
  labels: Pick<PlayerLabels, 'subtitleSdh' | 'subtitleForced' | 'subtitleAuto'>;
  children: ReactNode;
}

/** Gives the captions menu and the `c` key what the native text tracks lack: forced, SDH and machine-made, and a name in the page language. */
export function SubtitleNamingProvider({ tracks, hints, labels, children }: Props) {
  const { subtitleSdh, subtitleForced, subtitleAuto } = labels;
  const machine = hints?.machine;
  const value = useMemo<SubtitleNaming>(() => {
    const suffixes = { sdh: subtitleSdh, forced: subtitleForced, auto: subtitleAuto };
    const find = (t: NativeText) => tracks.find((r) => r.name === t.label && (r.lang ?? '').toLowerCase() === (t.language ?? '').toLowerCase());
    const variantOf = (t: NativeText): SubtitleVariant => {
      const rendition = find(t);
      return rendition ? subtitleVariant(rendition, machine ? { machine } : undefined) : 'full';
    };
    return { variantOf, nameOf: (t) => subtitleTrackName({ name: t.label ?? '', lang: t.language }, variantOf(t), pageLocale(), suffixes) };
  }, [tracks, machine, subtitleSdh, subtitleForced, subtitleAuto]);
  return <Naming.Provider value={value}>{children}</Naming.Provider>;
}
