import React from 'react';
import { renderToReadableStream, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Flag, LanguageFlag } from './Flag';

async function page(node: React.ReactNode) {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

describe('Flag on the server', () => {
  it('stands in the HTML of the page', async () => {
    const html = await page(<LanguageFlag code="pt-BR" className="h-3 w-4" />);
    expect(html).toContain('<svg');
    expect(html).toContain('h-3 w-4');
  });

  it('is there at once for the next request', async () => {
    await page(<Flag countryCode="de" />);
    expect(renderToString(<Flag countryCode="DE" />)).toContain('<svg');
  });

  it('is an empty box where nothing can wait, and nothing for an unknown code', () => {
    expect(renderToString(<Flag countryCode="JP" className="w-4" />)).not.toContain('<svg');
    expect(renderToString(<Flag countryCode="JP" className="w-4" />)).toContain('w-4');
    expect(renderToString(<Flag countryCode="??" />)).toBe('');
  });
});
