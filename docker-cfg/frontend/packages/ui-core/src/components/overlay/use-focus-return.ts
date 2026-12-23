import * as React from 'react';

type AutoFocusHandler = (event: Event) => void;

/**
 * Brings the focus back to the element that had it when a modal opened.
 *
 * Radix gives it back only to a `*Trigger`. A modal opened from code (`open` in the host's state, no trigger) left the
 * focus on `<body>`: a keyboard or screen-reader user starts again at the top of the page.
 *
 * It steps aside when the host's own `onCloseAutoFocus` called `preventDefault()`, when the host has moved the focus
 * already, and when the opener is gone; then Radix does what it did.
 */
export function useFocusReturn(onOpenAutoFocus?: AutoFocusHandler, onCloseAutoFocus?: AutoFocusHandler) {
  const opener = React.useRef<HTMLElement | null>(null);

  return {
    onOpenAutoFocus: (event: Event) => {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const target = opener.current;
      opener.current = null;
      const active = document.activeElement;
      if (event.defaultPrevented || !target?.isConnected || (active && active !== document.body)) return;
      event.preventDefault();
      target.focus();
    },
  };
}
