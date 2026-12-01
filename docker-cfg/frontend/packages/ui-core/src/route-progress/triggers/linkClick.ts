/**
 * Which link clicks are page navigations the bar should react to. Pure: it reads the event,
 * the anchor and the base URL, and answers with the destination or `null`.
 */

/**
 * The parts of an anchor we read; a real `HTMLAnchorElement` fits, and so does an SVG `<a>`,
 * whose `href` and `target` are `SVGAnimatedString`s rather than strings (a map country, a chart
 * segment), so both are read as attributes when they are not strings.
 */
export interface AnchorLike {
  href: string | { baseVal: string };
  target: string | { baseVal: string };
  hasAttribute(name: string): boolean;
  getAttribute?(name: string): string | null;
}

/** An attribute as a string, from an HTML anchor (string) or an SVG one (`baseVal`). */
function read(anchor: AnchorLike, name: 'href' | 'target'): string {
  const v = anchor[name];
  if (typeof v === 'string') return v;
  return anchor.getAttribute?.(name) ?? v?.baseVal ?? '';
}

export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: { closest?(selector: string): AnchorLike | null } | EventTarget | null;
}

/** Opt-out on one anchor: `<a data-no-route-progress>`. */
export const NO_PROGRESS_ATTR = 'data-no-route-progress';

/** The URL a plain left click on a same-origin link goes to, else `null`. */
export function clickDestination(event: ClickLike, baseHref: string): URL | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const el = event.target as { closest?(selector: string): AnchorLike | null } | null;
  const anchor = el && typeof el.closest === 'function' ? el.closest('a[href]') : null;
  if (!anchor) return null;
  const href = read(anchor, 'href');
  const target = read(anchor, 'target');
  if (!href) return null;
  if (target && target !== '_self') return null;
  if (anchor.hasAttribute('download') || anchor.hasAttribute(NO_PROGRESS_ATTR)) return null;
  let url: URL;
  try {
    url = new URL(href, baseHref);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin !== new URL(baseHref).origin) return null;
  return url;
}
