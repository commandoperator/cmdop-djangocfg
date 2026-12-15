/** @jsxImportSource react */

'use client';

import '../styles/base.css';
import '../styles/video/captions.css';
import '../styles/video/theme.css';
import { qualityText } from '@videojs/core/i18n/text/menu';
import { Menu } from '@videojs/react';
import { Text as TextPrimitive } from '@videojs/react';
import { SwitchesIcon as SwitchesIconPrimitive } from '@videojs/react/icons';

import { MenuChevron } from './menu-chevron';
import { RadioItem } from './radio-item';
import { cn } from '../lib/resolve-class-name';

export interface HeightMenuProps extends Omit<Menu.RootProps, 'children'> {
  /** `value` is what `onValueChange` gets back; the first option is the current one when `value` matches none. */
  /** `short` is what the collapsed settings row shows (the full `label` is long for some, e.g. `Automatycznie (720p)`); absent: `label`. */
  options: { value: string; label: string; short?: string }[];
  value: string;
  onValueChange: (value: string) => void;
}

/** The skin's quality submenu over a fixed list of picture heights, for a source the engine cannot list (a progressive file). */
export function HeightMenu({ options, value, onValueChange, ...props }: HeightMenuProps) {
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <Menu.Root {...props}>
        <Menu.Trigger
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
          <SwitchesIconPrimitive
            className={cn(
              'shrink-0 drop-shadow-media-icon text-media-muted-foreground',
              'size-media-icon',
              'group-media-highlighted/menu-trigger-item:text-inherit'
            )}
          />
          <TextPrimitive token={qualityText.key}>{qualityText.text}</TextPrimitive>
          <span className={'ms-auto inline-flex min-w-0 items-center gap-1 ps-2'}>
            <span className={'max-w-32 truncate opacity-65'}>{current?.short ?? current?.label}</span>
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
            <TextPrimitive token={qualityText.key}>{qualityText.text}</TextPrimitive>
          </Menu.Item>
          <Menu.Separator
            className={cn(
              'my-1 block border-b border-media-border media-high-contrast:border-media-foreground/25',
              'shadow-media-separator'
            )}
          />
          <Menu.RadioGroup
            value={current?.value ?? ''}
            onValueChange={onValueChange}
            className={cn(
              'flex [max-height:inherit] flex-col gap-0.5',
              '[anchor-scope:--media-menu-item-highlight-anchor]',
              'media-anchored:before:anchor-media-highlight',
              'media-transitioning:before:hidden',
              'media-transitioning:[&_*]:before:hidden',
              'media-anchored:has-data-[highlighted=]:before:duration-0'
            )}
          >
            {options.map((o) => (
              <RadioItem key={o.value} value={o.value}>
                <span>{o.label}</span>
              </RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
    </Menu.Root>
  );
}
