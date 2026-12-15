/** @jsxImportSource react */

'use client';

import { Menu } from '@videojs/react';

import { RadioItem } from './videojs/ui/radio-item';
import { cn } from './videojs/lib/resolve-class-name';

/**
 * One row of a `PlaylistList`. The package knows nothing of what a row is (a sound, a version of a film, later an episode or a trailer):
 * the owner of the list names it, in the page language.
 */
export interface PlaylistListItem {
  id: string;
  name: string;
  /** A second, quieter line under the name. */
  detail?: string | undefined;
  /** A short pill after the name. */
  badge?: string | undefined;
  /** A quiet word after the name ("probably", "find"). */
  mark?: string | undefined;
  /** Shown but not pickable. */
  disabled?: boolean | undefined;
  /** A lookup runs for this row: a small spinner. */
  busy?: boolean | undefined;
  /** A passing hint for tests and styling (`data-audio-state`). */
  state?: string | undefined;
  /** The `id` of the heading this row is nested under: drawn indented. */
  group?: string | undefined;
  /** Drawn as a label above its sub-rows, never picked. */
  heading?: boolean | undefined;
}

export interface PlaylistListProps {
  items: readonly PlaylistListItem[];
  /** The id drawn as checked; `undefined`: none. */
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  className?: string;
}

/**
 * The one list of choices inside the skin's menus: a radio group (arrow keys, Enter, Escape, focus back to the trigger are the library's),
 * each row a name, an optional second line and pill, sub-rows indented under a heading. Rows are at least 44 px high on a touch screen. The
 * sound picker is the first list on it (`AudioList`); it is shaped so that episodes or a "next" list can use the same rows.
 */
export function PlaylistList({ items, selectedId, onSelect, className }: PlaylistListProps) {
  return (
    <Menu.RadioGroup value={selectedId ?? ''} onValueChange={onSelect} className={cn('flex [max-height:inherit] flex-col gap-0.5', className)}>
      {items.map((item) =>
        item.heading ? (
          <div key={item.id} role="presentation" data-playlist-heading="" className={'px-2 pb-0.5 pt-1.5 text-xs opacity-60 first:pt-0.5'}>
            <span className={'truncate'}>{item.name}</span>
          </div>
        ) : (
          <PlaylistRow key={item.id} item={item} />
        ),
      )}
    </Menu.RadioGroup>
  );
}

function PlaylistRow({ item }: { item: PlaylistListItem }) {
  return (
    <RadioItem value={item.id} disabled={item.disabled} data-audio-state={item.state} data-nested={item.group ? '' : undefined} className={cn('pointer-coarse:min-h-11', item.group && 'ps-5')}>
      <span className={'flex min-w-0 flex-col'}>
        <span className={'inline-flex min-w-0 items-baseline gap-1.5'}>
          <span className={'truncate'}>{item.name}</span>
          {item.busy && <span aria-hidden className={'inline-block size-3 shrink-0 animate-spin self-center rounded-full border-2 border-current border-t-transparent opacity-60'} />}
          {item.mark && <span className={'shrink-0 text-xs opacity-60'}>{item.mark}</span>}
          {item.badge && <span className={'shrink-0 rounded-full bg-white/15 px-1.5 text-[0.6875rem] leading-4'}>{item.badge}</span>}
        </span>
        {item.detail && <span className={'truncate text-xs opacity-60'}>{item.detail}</span>}
      </span>
    </RadioItem>
  );
}
