import { describe, expect, it } from 'vitest';

import { stackWithPlace } from '../capture';

const at = (stack: unknown) => stackWithPlace({ error: { stack }, filename: 'https://x.test/a.js', lineno: 7, colno: 3 });

describe('stackWithPlace', () => {
  it('names the file of a script that does not parse', () => {
    expect(at('SyntaxError: Invalid or unexpected token')).toBe(
      'SyntaxError: Invalid or unexpected token\n    at https://x.test/a.js:7:3',
    );
  });

  it.each([
    ['Chrome', 'TypeError: a is undefined\n    at run (https://x.test/b.js:1:20)\n    at https://x.test/b.js:9:1'],
    ['Firefox', 'run@https://x.test/b.js:1:20\n@https://x.test/b.js:9:1\n'],
    ['Safari', 'global code@https://x.test/b.js:1:20'],
    ['an extension', 'Error: no\n    at chrome-extension://abc/c.js:2:4'],
  ])('leaves a stack with frames as it is: %s', (_name, stack) => {
    expect(at(stack)).toBe(stack);
  });

  it('takes no address in the message for a frame', () => {
    expect(at('Error: could not read https://x.test/data:1:2')).toContain('\n    at https://x.test/a.js:7:3');
  });

  it('gives the place alone when there is no stack', () => {
    expect(at(undefined)).toBe('at https://x.test/a.js:7:3');
    expect(at({})).toBe('at https://x.test/a.js:7:3');
  });

  it('says so when even the file is withheld ("Script error.")', () => {
    expect(stackWithPlace({ error: null, filename: '', lineno: 0, colno: 0 })).toBe('at <unknown>:0:0');
  });
});
