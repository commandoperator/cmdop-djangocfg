import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Masonry, MasonryItem } from './context/MasonryProvider';

// Server render and bad sizes (complex-widgets-safety, step 1): the grid renders its placeholder on the server and
// never throws on a column count it cannot use.
describe('Masonry on the server', () => {
  const tiles = [1, 2, 3].map((id) => (
    <MasonryItem key={id}>
      <div>Tile {id}</div>
    </MasonryItem>
  ));

  it('renders the placeholder with required props only', () => {
    const html = renderToString(<Masonry>{tiles}</Masonry>);
    expect(html).toContain('data-slot="masonry"');
    expect(html).toContain('data-slot="masonry-fallback"');
  });

  it.each([
    ['negative', { columnCount: -2 }],
    ['fraction', { columnCount: 2.5 }],
    ['zero width, no gap', { columnWidth: 0, gap: 0 }],
    ['no children', {}],
  ])('does not throw: %s', (_label, props) => {
    expect(() => renderToString(<Masonry {...props}>{_label === 'no children' ? null : tiles}</Masonry>)).not.toThrow();
  });
});
