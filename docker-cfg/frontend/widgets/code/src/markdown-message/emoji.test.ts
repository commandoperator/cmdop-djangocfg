import { describe, expect, it } from 'vitest';

import { hasEmojiName } from './emoji';

describe('hasEmojiName', () => {
  it.each([':smile:', 'done :white_check_mark: now', ':+1:', ':-1:', ':100:', ':E-mail:'])('%s needs the table', (text) => {
    expect(hasEmojiName(text)).toBe(true);
  });
  it.each(['at 10:30:45', 'a plain text', 'done 😄', 'one: two', 'https://example.com/a', '`a` : `b` :'])('%s does not', (text) => {
    expect(hasEmojiName(text)).toBe(false);
  });
});
