'use client';

import type { CSSProperties } from 'react';

import { cn } from '../../../lib';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { renderItems } from './render-items';
import type { MenuBuilderProps } from './types';

/**
 * MenuBuilder — declarative menu.
 *
 * Pass `items: MenuItem[]` and a trigger; it renders a fully accessible
 * menu through the existing Radix `DropdownMenu*` primitives (items,
 * submenus, radio groups, checkboxes, separators, section labels,
 * shortcuts, icons, descriptions).
 *
 * With `header` or `footerItems` the panel pins them and scrolls only the
 * items between: a long menu on a short viewport keeps its identity card and
 * its last action in view instead of scrolling them away.
 *
 * @example
 * <MenuBuilder items={menu} side="top" align="start">
 *   <Button variant="ghost" size="icon"><Plus /></Button>
 * </MenuBuilder>
 */
export function MenuBuilder({
  items,
  children,
  open,
  onOpenChange,
  defaultOpen,
  side,
  align = 'start',
  sideOffset,
  alignOffset,
  contentClassName,
  submenuClassName,
  showDescriptions = true,
  header,
  footerItems,
  maxHeight = '32rem',
  dir,
}: MenuBuilderProps) {
  const opts = { showDescriptions, submenuClassName };
  const hasFooter = (footerItems?.length ?? 0) > 0;
  const pinned = header != null || hasFooter;

  // Pinned: the panel itself does not scroll (the primitive's overflow and
  // padding are replaced); the middle region does. The pinned edges use the
  // panel's own border colour, not the softer in-list `--divider`: in dark
  // themes the divider vanishes and a half-scrolled row would sit flush on the
  // footer. The height cap still
  // reads the space Radix measured to the viewport edge.
  const pinnedClass = pinned
    ? 'flex flex-col overflow-hidden p-0 max-h-[min(var(--radix-dropdown-menu-content-available-height),var(--menu-max-height))]'
    : undefined;
  const pinnedStyle = pinned ? ({ '--menu-max-height': maxHeight } as CSSProperties) : undefined;

  const body = pinned ? (
    <>
      {header != null ? <div className="shrink-0 p-(--menu-padding)">{header}</div> : null}
      <div
        data-slot="menu-scroll"
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain p-(--menu-padding)',
          header != null && 'border-t border-border',
        )}
      >
        {renderItems(items, opts)}
      </div>
      {hasFooter ? (
        <div data-slot="menu-footer" className="shrink-0 border-t border-border p-(--menu-padding)">
          {renderItems(footerItems!, opts)}
        </div>
      ) : null}
    </>
  ) : (
    renderItems(items, opts)
  );

  return (
    <DropdownMenu
      open={open}
      onOpenChange={onOpenChange}
      defaultOpen={defaultOpen}
      dir={dir}
    >
      {/* The trigger opens the menu on click; suppress its focus-visible ring
          so there's no stray outline around the avatar/button. */}
      <DropdownMenuTrigger asChild className="focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0">
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        style={pinnedStyle}
        // select-none: menu labels shouldn't be text-selectable (feels crisp).
        className={cn('min-w-56 max-w-xs select-none', pinnedClass, contentClassName)}
      >
        {body}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
