import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { RelativeTimeCard } from '.';

describe('RelativeTimeCard', () => {
  it('renders an unparseable date as "Invalid date" in every format instead of throwing', () => {
    for (const format of ['relative', 'auto', 'datetime', 'custom'] as const) {
      const html = renderToString(<RelativeTimeCard date="15.03.2024 14:30" format={format} />);
      expect(html).toContain('Invalid date');
      expect(html).not.toContain('dateTime=');
    }
  });

  it('still formats an ISO date', () => {
    const html = renderToString(<RelativeTimeCard date="2024-03-15T14:30:00Z" format="custom" outputFormat="YYYY-MM-DD" timeZone="UTC" />);
    expect(html).toContain('2024-03-15');
  });
});
