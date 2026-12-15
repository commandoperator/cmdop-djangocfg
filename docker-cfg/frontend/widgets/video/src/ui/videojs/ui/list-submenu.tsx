/** @jsxImportSource react */

'use client';

import '../styles/base.css';
import '../styles/video/captions.css';
import '../styles/video/theme.css';
import type { ReactNode } from 'react';
import { Menu } from '@videojs/react';

import { MenuChevron } from './menu-chevron';
import { cn } from '../lib/resolve-class-name';

export interface ListSubmenuProps extends Omit<Menu.RootProps, 'children'> {
  /** The entry's icon, drawn at its start. */
  icon: ReactNode;
  /** The entry's name: also the label of the back row inside. */
  title: ReactNode;
  /** The quiet value after the name (the current pick). */
  value?: string | undefined;
  /** Something is wrong: the entry is drawn marked (`data-attention`). */
  attention?: boolean | undefined;
  /** The list inside (a `PlaylistList`). */
  children: ReactNode;
}

/**
 * One entry of the settings menu that opens a list (sound and version, another video, what is wrong): the row with an icon, a name and the
 * current value, and the sliding panel with a back row and the list. `AudioTrackMenu` and the host's `ExtraMenus` entries are all this.
 */
export function ListSubmenu({ icon, title, value, attention, children, ...props }: ListSubmenuProps) {
  return (
    <Menu.Root {...props}>
      <>
        <Menu.Trigger
          data-attention={attention ? '' : undefined}
          className={cn(
            'group/menu-trigger-item',
            'relative flex cursor-pointer select-none items-center gap-1.5 rounded-media-menu-item px-2 py-1.5 text-start whitespace-nowrap',
            'focus-ring-media',
            'media-highlighted:highlight-media',
            'focus-visible:outline-media-ring focus-visible:outline-offset-2',
            'text-shadow-media',
            'transition-[background-color,color] duration-media-fast ease-in-out',
            'media-anchored:duration-media-instant media-anchored:media-highlighted:duration-media-slow',
            'justify-between tabular-nums text-inherit',
            'data-[availability=unavailable]:hidden data-[availability=unsupported]:hidden',
            'aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
            'media-anchored:data-highlighted:[anchor-name:--media-menu-item-highlight-anchor]',
            'media-anchored:media-highlighted:bg-transparent'
          )}
        >
          <span
            aria-hidden
            className={cn(
              'inline-flex shrink-0 drop-shadow-media-icon text-media-muted-foreground',
              '[&>svg]:size-media-icon',
              'group-media-highlighted/menu-trigger-item:text-inherit',
              'group-data-attention/menu-trigger-item:text-destructive'
            )}
          >
            {icon}
          </span>
          {title}
          <span className={'ms-auto inline-flex min-w-0 items-center gap-1 ps-2'}>
            {value ? <span className={'max-w-24 truncate opacity-65'}>{value}</span> : null}
            <MenuChevron />
          </span>
        </Menu.Trigger>
        <Menu.Content
          className={cn(
            '[anchor-scope:--media-menu-item-highlight-anchor]',
            'media-anchored:before:anchor-media-highlight',
            'media-transitioning:before:hidden',
            'media-transitioning:[&_*]:before:hidden',
            'media-anchored:has-data-[highlighted=]:before:duration-0',
            'not-data-submenu:flex not-data-submenu:flex-col not-data-submenu:gap-0.5',
            'not-data-submenu:data-child-open:blur-media-hidden',
            'not-data-submenu:data-child-open:before:hidden',
            'data-submenu:media-transitioning:pointer-events-none data-submenu:media-transitioning:overflow-hidden',
            'data-submenu:media-transitioning:blur-media-hidden',
            'absolute max-h-[inherit] overflow-auto overscroll-none outline-hidden',
            'transition-[translate,filter] duration-media-menu ease-out',
            'not-data-submenu:inset-x-1 not-data-submenu:top-1',
            'not-data-submenu:data-child-open:-translate-x-full',
            'not-data-submenu:data-child-open:rtl:translate-x-full',
            'data-submenu:inset-x-0 data-submenu:top-0 data-submenu:z-10 data-submenu:max-h-[inherit] data-submenu:p-1',
            'data-submenu:media-transitioning:translate-x-full data-submenu:media-transitioning:rtl:-translate-x-full'
          )}
        >
          <Menu.Item
            className={cn(
              'group/menu-back-item',
              'relative flex cursor-pointer select-none items-center gap-1.5 rounded-media-menu-item px-2 py-1.5 text-start whitespace-nowrap',
              'focus-ring-media',
              'media-highlighted:highlight-media',
              'focus-visible:outline-media-ring focus-visible:outline-offset-2',
              'text-shadow-media',
              'transition-[background-color,color] duration-media-fast ease-in-out',
              'media-anchored:duration-media-instant media-anchored:media-highlighted:duration-media-slow',
              'mb-0.5 w-full'
            )}
          >
            <MenuChevron back />
            {title}
          </Menu.Item>
          <Menu.Separator
            className={cn(
              'my-1 block border-b border-media-border media-high-contrast:border-media-foreground/25',
              'shadow-media-separator'
            )}
          />
          <div
            className={cn(
              'flex [max-height:inherit] flex-col',
              '[anchor-scope:--media-menu-item-highlight-anchor]',
              'media-anchored:before:anchor-media-highlight',
              'media-transitioning:before:hidden',
              'media-transitioning:[&_*]:before:hidden',
              'media-anchored:has-data-[highlighted=]:before:duration-0'
            )}
          >
            {children}
          </div>
        </Menu.Content>
      </>
    </Menu.Root>
  );
}
