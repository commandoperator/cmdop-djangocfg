'use client';

/**
 * ChoiceMenu: one choice out of a short list. A menu on a wide screen, a sheet from below on a phone.
 *
 * For a language, a sound track, a quality, a currency: each row may have a picture, a second line, a mark at its end, a heading over its group.
 * For a long list that needs a search take `Combobox`, for a field of a form `Select`.
 */

import { Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { Slot } from '@radix-ui/react-slot';

import { useIsMobile } from '../../../hooks';
import { cn } from '../../../lib/utils';
import { Button } from '../../forms/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '../../navigation/dropdown-menu';
import { Link } from '../../navigation/link';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '../drawer';

export interface ChoiceMenuItem {
  /** Stays the same while the row changes: the focus keeps to it. */
  id: string;
  name: string;
  /** Before the name: a flag, an icon. */
  leading?: React.ReactNode;
  /** A second, quieter line: `720p`. */
  detail?: React.ReactNode;
  /** At the end of the row: `searching`, `not found`, a badge. */
  mark?: React.ReactNode;
  /** The row can be reached and read, and a press on it does nothing. */
  disabled?: boolean;
  /** Makes the row a real link, for search engines and "open in a new tab". */
  href?: string;
  /** The heading it stands under. Rows without one come first. */
  group?: string;
}

/** What a row is given: spread it on the element. */
export type ChoiceRowProps = React.HTMLAttributes<HTMLElement> & { 'data-slot': string };

export interface ChoiceMenuProps<T extends ChoiceMenuItem = ChoiceMenuItem> {
  items: readonly T[];
  /** `id` of the present choice. */
  value?: string | null;
  /** A press on a row, the present one too. The list closes. With `href` only a plain click calls it, and the browser follows the link. */
  onSelect?: (id: string) => void;
  /** What is chosen here: the name of the list, the title of the sheet, and with the present choice the name of the trigger. */
  label: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Your own button. Without it: an outline button with the picture and the name of the present choice. */
  trigger?: React.ReactElement;
  align?: 'start' | 'center' | 'end';
  /** A sheet from below on a phone. @default true */
  phoneSheet?: boolean;
  /** For the opened list, menu and sheet: a width, or a higher `z-` over a player. */
  contentClassName?: string;
  /** For the dimmed ground behind the sheet. */
  overlayClassName?: string;
  rowClassName?: string;
  /** Draws the row as your own element, such as the link of a router. Spread `row` on it; it must take a `ref`. */
  renderRow?: (item: T, row: ChoiceRowProps) => React.ReactElement;
}

function inGroups<T extends ChoiceMenuItem>(items: readonly T[]): [string | undefined, T[]][] {
  const groups = new Map<string | undefined, T[]>([[undefined, []]]);
  for (const item of items) {
    const rows = groups.get(item.group);
    if (rows) rows.push(item);
    else groups.set(item.group, [item]);
  }
  return [...groups].filter(([, rows]) => rows.length > 0);
}

function RowBody({ item, active }: { item: ChoiceMenuItem; active: boolean }) {
  return (
    <>
      {item.leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{item.name}</span>
        {item.detail != null && <span className="block truncate text-xs font-normal text-muted-foreground">{item.detail}</span>}
      </span>
      {item.mark != null && <span className="shrink-0 text-xs font-normal text-muted-foreground">{item.mark}</span>}
      <Check className={cn('size-4 shrink-0 text-primary', !active && 'invisible')} aria-hidden />
    </>
  );
}

const plainClick = (e: React.MouseEvent) => e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

export function ChoiceMenu<T extends ChoiceMenuItem>({
  items,
  value,
  onSelect,
  label,
  open: openFromOutside,
  onOpenChange,
  trigger,
  align = 'end',
  phoneSheet = true,
  contentClassName,
  overlayClassName,
  rowClassName,
  renderRow,
}: ChoiceMenuProps<T>) {
  const [ownOpen, setOwnOpen] = React.useState(false);
  const open = openFromOutside ?? ownOpen;
  const setOpen = (next: boolean) => {
    if (openFromOutside === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const asSheet = useIsMobile() && phoneSheet;
  const ids = React.useId();
  const current = items.find((item) => item.id === value);
  const groups = inGroups(items);
  const asLinks = items.some((item) => item.href !== undefined);

  const button = trigger ?? (
    <Button variant="outline" aria-label={current ? `${label}: ${current.name}` : label}>
      {current?.leading}
      <span className="truncate">{current?.name ?? label}</span>
      <ChevronDown aria-hidden />
    </Button>
  );

  /** The element of a row: yours, a link or a button. */
  const draw = (item: T, own: Omit<ChoiceRowProps, 'data-slot'>) => {
    const active = item.id === value;
    const row = {
      ...own,
      'data-slot': 'choice-menu-row',
      'aria-disabled': item.disabled || undefined,
      children: <RowBody item={item} active={active} />,
    } satisfies ChoiceRowProps;
    if (renderRow) return renderRow(item, row);
    // A link that leads nowhere for now is no link: `aria-disabled` alone would still be followed.
    if (item.href !== undefined && !item.disabled) return <Link {...row} href={item.href} aria-current={active ? 'page' : undefined} />;
    return <button type="button" {...row} aria-current={asLinks && active ? 'true' : undefined} />;
  };

  if (asSheet) {
    const move = (e: React.KeyboardEvent<HTMLElement>) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step) return;
      const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-slot=choice-menu-row]')];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      if (at < 0) return;
      e.preventDefault();
      rows[(at + step + rows.length) % rows.length]?.focus();
    };
    return (
      <>
        <Slot aria-haspopup="dialog" aria-expanded={open} data-state={open ? 'open' : 'closed'} onClick={() => setOpen(true)}>
          {button}
        </Slot>
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent height="auto" className={contentClassName} overlayClassName={overlayClassName}>
            <DrawerHeader>
              <DrawerTitle>{label}</DrawerTitle>
            </DrawerHeader>
            {/* Links are no radio buttons: then it is a list of links with the present one marked. */}
            <div role={asLinks ? 'group' : 'radiogroup'} aria-label={label} onKeyDown={move} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-6">
              {groups.map(([group, rows], n) => (
                <div key={group ?? ''} role={group ? 'group' : undefined} aria-labelledby={group ? `${ids}-${n}` : undefined} className="flex flex-col gap-1.5">
                  {group && <div id={`${ids}-${n}`} className="px-1 text-xs font-medium text-muted-foreground">{group}</div>}
                  {rows.map((item) => {
                    const active = item.id === value;
                    return (
                      <React.Fragment key={item.id}>
                        {draw(item, {
                          ...(asLinks ? {} : { role: 'radio', 'aria-checked': active }),
                          className: cn(
                            'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-start text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                            active ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent',
                            item.disabled && 'cursor-default opacity-50 hover:bg-transparent',
                            rowClassName,
                          ),
                          onClick: (e) => {
                            if (item.disabled || (item.href !== undefined && !plainClick(e))) return;
                            onSelect?.(item.id);
                            setOpen(false);
                          },
                        })}
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
          </DrawerContent>
        </Drawer>
      </>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} aria-label={label} aria-labelledby={undefined} className={contentClassName}>
        <DropdownMenuPrimitive.RadioGroup value={value ?? ''}>
          {groups.map(([group, rows], n) => (
            <DropdownMenuPrimitive.Group key={group ?? ''} role={group ? 'group' : 'presentation'} aria-labelledby={group ? `${ids}-${n}` : undefined}>
              {group && <DropdownMenuLabel id={`${ids}-${n}`}>{group}</DropdownMenuLabel>}
              {rows.map((item) => {
                const active = item.id === value;
                const className = cn(
                  'relative flex w-full cursor-default select-none items-center gap-2 rounded-[var(--radius-sm)] px-(--menu-item-px) py-(--menu-item-py) text-start text-(length:--menu-font-size) outline-none transition-colors focus:bg-foreground/[0.07]',
                  active && 'bg-accent',
                  item.disabled && 'opacity-50',
                  rowClassName,
                );
                // Not Radix's `disabled`: that takes the row out of the arrow keys, and "not found" would never be heard.
                const choose = (e: Event) => (item.disabled ? e.preventDefault() : onSelect?.(item.id));
                return asLinks ? (
                  <DropdownMenuPrimitive.Item key={item.id} asChild textValue={item.name} onSelect={choose}>
                    {draw(item, { className })}
                  </DropdownMenuPrimitive.Item>
                ) : (
                  <DropdownMenuPrimitive.RadioItem key={item.id} value={item.id} asChild textValue={item.name} onSelect={choose}>
                    {draw(item, { className })}
                  </DropdownMenuPrimitive.RadioItem>
                );
              })}
            </DropdownMenuPrimitive.Group>
          ))}
        </DropdownMenuPrimitive.RadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
ChoiceMenu.displayName = 'ChoiceMenu';
