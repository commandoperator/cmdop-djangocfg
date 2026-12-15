/** @jsxImportSource react */

'use client';

import { createContext, useContext } from 'react';

import { ListSubmenu } from './videojs/ui/list-submenu';
import { PlaylistList, type PlaylistListItem } from './PlaylistList';

/**
 * One list the host adds to the skin's settings menu beside Sound and version ("Another video", "Something wrong?"). The package knows nothing of
 * what it is: the host names it in the page language and carries out a pick. Every entry is a `ListSubmenu` of a `PlaylistList`.
 */
export interface ListMenuEntry {
  id: string;
  /** The entry's name, also the back row's. */
  title: string;
  /** The quiet current value after the name. */
  value?: string | undefined;
  items: readonly PlaylistListItem[];
  /** The id drawn as checked; `undefined`: none (a list of actions). */
  selectedId?: string | undefined;
  onSelect: (id: string) => void;
  /** Which small icon: another video, a question, or an information mark. */
  icon: 'video' | 'help' | 'info';
  /** Something is wrong: the entry is drawn marked. */
  attention?: boolean | undefined;
}

/** The entries the host adds after the Audio entry of the settings menu; none by default (a story, or a page with nothing to add). */
export const ExtraMenus = createContext<readonly ListMenuEntry[]>([]);

const svg = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ICONS = {
  // Two stacked frames: another take of the same film.
  video: (
    <svg {...svg}>
      <rect x="3" y="7" width="14" height="12" rx="2" />
      <path d="M7 3h12a2 2 0 0 1 2 2v10" />
    </svg>
  ),
  info: (
    <svg {...svg}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </svg>
  ),
  help: (
    <svg {...svg}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.7" />
      <path d="M12 17h.01" />
    </svg>
  ),
} as const;

/** The host's extra entries in the settings menu. Nothing when there are none. */
export function ExtraMenuEntries() {
  const entries = useContext(ExtraMenus);
  return (
    <>
      {entries.map((entry) => (
        <ListSubmenu key={entry.id} icon={ICONS[entry.icon]} title={entry.title} value={entry.value} attention={entry.attention}>
          <PlaylistList items={entry.items} selectedId={entry.selectedId} onSelect={entry.onSelect} />
        </ListSubmenu>
      ))}
    </>
  );
}
