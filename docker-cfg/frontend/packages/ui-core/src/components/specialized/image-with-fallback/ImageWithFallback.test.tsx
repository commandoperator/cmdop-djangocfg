import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ImageWithFallback } from './index';

/**
 * The image is loaded once, by the rendered <img>: the server already sends that <img> (no placeholder div that
 * a detached `new Image()` replaces later), so the browser's own lazy loading, srcSet and sizes decide the fetch.
 */
describe('ImageWithFallback', () => {
  it('renders the real <img> from the first paint, lazy by default', () => {
    const html = renderToStaticMarkup(<ImageWithFallback src="/a.jpg" alt="A house" />);
    expect(html).toMatch(/^<img /);
    expect(html).toContain('src="/a.jpg"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('data-phase="loading"');
  });

  it('loads eagerly with priority', () => {
    expect(renderToStaticMarkup(<ImageWithFallback src="/a.jpg" priority />)).toContain('loading="eager"');
  });

  it('passes srcSet and sizes to the <img>, so the browser picks one candidate', () => {
    const html = renderToStaticMarkup(
      <ImageWithFallback src="/a-800.jpg" srcSet="/a-400.jpg 400w, /a-800.jpg 800w" sizes="(max-width: 640px) 100vw, 50vw" />,
    );
    expect(html).toMatch(/srcset="\/a-400\.jpg 400w, \/a-800\.jpg 800w"/i);
    expect(html).toContain('sizes="(max-width: 640px) 100vw, 50vw"');
  });

  it('paints the placeholder as the background while loading', () => {
    const html = renderToStaticMarkup(<ImageWithFallback src="/a.jpg" blurDataURL="data:image/png;base64,AAAA" />);
    expect(html).toContain('background-image:url(&quot;data:image/png;base64,AAAA&quot;)');
  });

  it('shows the fallback without a source', () => {
    const html = renderToStaticMarkup(<ImageWithFallback src="" fallbackContent={<span>No photo</span>} />);
    expect(html).not.toContain('<img');
    expect(html).toContain('No photo');
  });

  it('never forwards its own props to the DOM', () => {
    const html = renderToStaticMarkup(<ImageWithFallback src="/a.jpg" unoptimized fallbackIcon="car" showLoadingState={false} />);
    expect(html).not.toMatch(/unoptimized|fallbackicon|showloadingstate/i);
  });
});
