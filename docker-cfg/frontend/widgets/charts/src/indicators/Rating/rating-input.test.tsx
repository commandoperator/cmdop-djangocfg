import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Rating, RatingItem } from './Rating';

// Bad input and server render (complex-widgets-safety, step 4): the rating renders on the server and never throws on
// a value, a maximum or a step it cannot use.
const render = (props: React.ComponentProps<typeof Rating>, items = 5) =>
  renderToString(
    <Rating {...props}>
      {Array.from({ length: items }).map((_, i) => (
        <RatingItem key={i} index={i} />
      ))}
    </Rating>,
  );

describe('Rating input', () => {
  it.each([
    ['NaN value', { value: Number.NaN }],
    ['negative value', { value: -2 }],
    ['value past max', { value: 99 }],
    ['Infinity value', { value: Number.POSITIVE_INFINITY }],
    ['zero max', { value: 2, max: 0 }],
    ['negative max', { value: 2, max: -3 }],
    ['zero step', { value: 2, step: 0 }],
    ['NaN step', { value: 2, step: Number.NaN }],
  ])('renders: %s', (_label, props) => {
    expect(() => render(props as React.ComponentProps<typeof Rating>)).not.toThrow();
  });

  it('renders the items it is given with required props only', () => {
    const html = render({});
    expect(html.match(/role="radio"/g)?.length ?? 0).toBe(5);
  });
});
