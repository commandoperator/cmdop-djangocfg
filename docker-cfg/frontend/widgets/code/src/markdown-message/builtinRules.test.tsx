import React from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';

import { MarkdownMessage, urlChipRule } from './index';

const page = (content: string) => renderToString(<MarkdownMessage content={content} linkRules={[urlChipRule]} />);

it('a bare address becomes a chip, a named link stays a link', () => {
  expect(page('**See** https://example.com/docs/start')).toMatch(/<a [^>]*href="https:\/\/example\.com\/docs\/start"[^>]*title=/);
  expect(page('**See** [the docs](https://example.com/docs)')).toContain('>the docs<');
});

it('a name of an emoji shows as written until the table is there', () => {
  expect(page('**Released** :rocket:')).toContain(':rocket:');
});
