/**
 * Flag size inside an icon-only trigger. Fixed on purpose: presets stretch the
 * button (44px touch targets), and a flag sized from it would be cropped and oversized.
 */
export const ICON_FLAG_CLASS = 'h-[18px] w-6 shrink-0';

/**
 * A hairline around a flag of the list: the white part of Indonesia, Poland or Korea is lost on a white ground. It lies on the drawing and changes no size;
 * the box that still waits for its drawing has none (`Flag`).
 */
export const LIST_FLAG_CLASS = 'outline-1 -outline-offset-1 outline-black/15 dark:outline-white/20';
