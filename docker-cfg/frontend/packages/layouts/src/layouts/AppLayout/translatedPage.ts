import { installTranslationResilience } from 'translation-resilience';

/**
 * Keeps the page alive when the browser translates it (Chrome, Edge, Firefox).
 *
 * A translator takes text nodes out that React still holds. The next render that removes such a node, or inserts before it, throws, and one press on a
 * button leaves an empty page (facebook/react#11538). The library puts the old node back first. It observes nothing until a translator shows itself; until
 * then a wrong node of our own throws as before, afterwards the library forgives it.
 *
 * Called while `BaseApp` renders: it has to stand before the first commit that follows a translation. A second call changes nothing.
 */
export function keepTranslatedPageAlive(): void {
  if (typeof document === 'undefined') return;
  installTranslationResilience();
}
