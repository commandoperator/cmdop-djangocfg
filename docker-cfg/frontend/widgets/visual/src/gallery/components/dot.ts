/**
 * A dot stays a dot on a phone, where every button is given 44px; the finger gets the room around it from `::after`.
 * Sideways only half the gap, so a tap never lands on the neighbour.
 */
export const DOT_BTN =
  "relative !min-h-0 !min-w-0 rounded-full after:absolute after:-inset-x-1 after:-inset-y-4 after:content-['']"
