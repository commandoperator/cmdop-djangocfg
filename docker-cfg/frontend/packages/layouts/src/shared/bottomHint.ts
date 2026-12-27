/**
 * Where a small fixed card of ours stands above the bottom edge. A site with a bar of its own down there sets `--cfg-hint-bottom` (the whole distance, on
 * `:root` or for the pages and widths that have the bar); without it 1rem, or the phone's safe area when that is more. The install bar
 * publishes its height with the site's bar under it, so the larger of the two distances counts.
 */
export const BOTTOM_HINT_CLASS = 'bottom-[max(var(--cfg-hint-bottom,max(1rem,var(--safe-bottom,0px))),calc(var(--pwa-install-h,0px)+1rem))]';
