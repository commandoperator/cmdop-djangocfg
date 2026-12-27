import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';

import { OTPInput } from './index';

it('names the one input under the cells', () => {
  const input = (node: React.ReactElement) => renderToString(node).match(/<input[^>]*>/)?.[0];
  expect(input(<OTPInput aria-label="Enter code" />)).toContain('aria-label="Enter code"');
  expect(input(<OTPInput aria-labelledby="code-title" />)).toContain('aria-labelledby="code-title"');
});
