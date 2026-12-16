import { describe, expect, it } from 'vitest';

import { nestedInteractive } from './nested-interactive';

describe('nestedInteractive', () => {
  it('finds a button in a button and passes siblings', () => {
    expect(nestedInteractive('<button><span><button>x</button></span></button>')).toEqual(['button>button']);
    expect(nestedInteractive('<div role="combobox"><button>x</button></div><button>y</button>')).toEqual([]);
  });
});
