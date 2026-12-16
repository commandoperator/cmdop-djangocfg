'use client';

import * as React from 'react';

import { cn } from '../../lib/utils';
import { buttonVariants } from '../forms/button';
import type { FieldControlSize } from '../forms/control-size';

export interface ComboboxFieldProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onKeyDown'> {
  open: boolean;
  disabled?: boolean;
  size?: FieldControlSize;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}

/**
 * The closed state of a picker whose value holds its own controls (a chip's remove ×, "clear all").
 *
 * It looks like the outline `Button` the pickers used, but it is a focusable `div role="combobox"`: a `<button>` may
 * not contain another button (invalid HTML and a screen-reader trap), and the chips' remove buttons must stay real
 * buttons. Enter and Space toggle the list and ArrowDown opens it, through the same click a button trigger gets;
 * disabled is `aria-disabled` and out of the tab order. Use it inside `PopoverTrigger asChild`.
 */
export const ComboboxField = React.forwardRef<HTMLDivElement, ComboboxFieldProps>(
  ({ open, disabled = false, size, className, onKeyDown, onClick, children, ...props }, ref) => (
    <div
      ref={ref}
      role="combobox"
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      className={cn(
        buttonVariants({ variant: 'outline', size: size === undefined ? undefined : size }),
        'aria-disabled:pointer-events-none aria-disabled:opacity-50',
        className,
      )}
      {...props}
      onClick={(event) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || disabled || event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ' || (event.key === 'ArrowDown' && !open)) {
          event.preventDefault();
          // The same path as a click: `PopoverTrigger` toggles and the picker's own `onOpenChange` runs.
          event.currentTarget.click();
        }
      }}
    >
      {children}
    </div>
  ),
);
ComboboxField.displayName = 'ComboboxField';
