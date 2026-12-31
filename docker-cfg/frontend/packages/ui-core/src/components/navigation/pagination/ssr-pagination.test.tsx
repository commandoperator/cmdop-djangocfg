import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SSRPagination } from './ssr-pagination';

const html = (totalPages: number, currentPage = 1) =>
  renderToStaticMarkup(
    <SSRPagination
      currentPage={currentPage} totalPages={totalPages} totalItems={totalPages * 25 || 3} itemsPerPage={25}
      hasNextPage={currentPage < totalPages} hasPreviousPage={currentPage > 1} pathname="/people"
    />,
  );

describe('SSRPagination', () => {
  it('draws no page list where there is one page, and still says how many there are', () => {
    expect(html(1)).not.toContain('<nav');
    expect(html(1)).toContain('25');
  });

  it('links the other pages where there are some', () => {
    expect(html(3)).toContain('href="/people?page=2"');
  });

  it('keeps the way back for somebody on a page that is gone', () => {
    expect(html(1, 2)).toContain('href="/people"');
  });
});
