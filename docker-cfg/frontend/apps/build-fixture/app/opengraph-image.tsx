import { createOgCards } from '@djangocfg/widget-ogimage';

// Prerendered by `next build`, so scripts/build-fixture.mjs can read the bytes: a JPEG proves that `sharp`, a native
// dependency of the widget, loads from inside a built app. Without it the card would silently fall back to PNG.
export const runtime = 'nodejs';
export const alt = 'Build fixture';
const cards = createOgCards({ name: 'Build fixture', tagline: 'JPEG card', format: 'jpeg' });
export const size = cards.size;
export const contentType = cards.contentType;

export default function OpengraphImage() {
  return cards.brandCard('Fixture');
}
