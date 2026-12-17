/**
 * The data batch, server side (packages/@dev/completed/complex-components-safety, step 4): Carousel and BadgeOverflow
 * render on the server from minimal and bad input without throwing, nest no button inside a button and inject no
 * markup from a value. Their keyboard, re-render and resize paths are the `Safety` stories.
 */
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { nestedInteractive } from '../../test-utils/nested-interactive';
import { BadgeOverflow } from './badge-overflow';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from './carousel';

const SCRIPT = '<script>alert(1)</script>';

function carousel(slides: React.ReactNode[], props: React.ComponentProps<typeof Carousel> = {}) {
  return (
    <Carousel {...props}>
      <CarouselContent>
        {slides.map((slide, i) => (
          <CarouselItem key={i}>{slide}</CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  );
}

const badge = (_item: unknown, label: string) => <span className="badge">{label}</span>;

const CASES: Record<string, { minimal: React.ReactElement; bad: React.ReactElement[] }> = {
  Carousel: {
    minimal: carousel(['One']),
    bad: [
      carousel([]),
      carousel([SCRIPT], { orientation: 'vertical', opts: { startIndex: 99, loop: true } }),
      carousel(Array.from({ length: 500 }, (_, i) => `Slide ${i}`), { 'aria-label': SCRIPT }),
    ],
  },
  BadgeOverflow: {
    minimal: <BadgeOverflow items={[]} renderBadge={badge} />,
    bad: [
      <BadgeOverflow key="0" items={['a', null, undefined, 3] as unknown as string[]} renderBadge={badge} />,
      <BadgeOverflow key="1" items={[SCRIPT]} renderBadge={badge} renderOverflow={(n) => <b>+{n}</b>} />,
      <BadgeOverflow key="2" items={Array.from({ length: 2000 }, (_, i) => `tag-${i}`)} lineCount={0} renderBadge={badge} />,
      <BadgeOverflow
        key="3"
        items={[{ name: SCRIPT }, { name: '' }]}
        getBadgeLabel={(item) => item.name}
        lineCount={-1}
        renderBadge={badge}
      />,
    ],
  },
};

describe.each(Object.entries(CASES))('%s', (_name, cases) => {
  it('renders on the server from minimal props', () => {
    expect(renderToString(cases.minimal)).toContain('<');
  });

  it('renders bad input without throwing', () => {
    for (const element of cases.bad) expect(() => renderToString(element)).not.toThrow();
  });

  it('nests no button inside a button', () => {
    for (const element of [cases.minimal, ...cases.bad]) expect(nestedInteractive(renderToString(element))).toEqual([]);
  });

  it('does not inject markup from a value', () => {
    for (const element of cases.bad) expect(renderToString(element)).not.toContain('<script>');
  });
});

describe('BadgeOverflow', () => {
  it('hides its measuring copy from assistive technology', () => {
    const html = renderToString(<BadgeOverflow items={['React']} renderBadge={badge} />);
    expect(html).toMatch(/<div aria-hidden="true" class="pointer-events-none invisible/);
  });
});
