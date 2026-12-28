import { installTranslationResilience } from 'translation-resilience';

/**
 * Keeps the page alive when the browser translates it (Chrome, Edge, Firefox), for an app without `BaseApp`, which does it by itself.
 *
 *     // instrumentation-client.ts: it runs before React starts
 *     import { keepTranslatedPageAlive } from '@djangocfg/nextjs/translated-page';
 *     keepTranslatedPageAlive();
 *
 * A translator takes text nodes out that React still holds; the next press then left an empty page (facebook/react#11538). The library puts the old node
 * back first. It is idle until a translator shows itself. This entry loads nothing else, no React either. A second call changes nothing.
 */
export function keepTranslatedPageAlive(): void {
  if (typeof document === 'undefined') return;
  installTranslationResilience();
}
