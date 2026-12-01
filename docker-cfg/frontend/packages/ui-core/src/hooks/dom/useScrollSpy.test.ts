import { describe, expect, it } from 'vitest';

import { activeSection } from './useScrollSpy';

describe('activeSection', () => {
  const at = (...tops: number[]) => tops.map((top, i) => ({ id: `s${i}`, top }));
  it('is the first section before any reaches the line', () => expect(activeSection(at(300, 900, 1500), 100)).toBe('s0'));
  it('is the last section whose top reached the line', () => expect(activeSection(at(-800, 90, 700), 100)).toBe('s1'));
  it('keeps the last one past the end', () => expect(activeSection(at(-2000, -900, -10), 100)).toBe('s2'));
  it('is null with no sections', () => expect(activeSection([], 0)).toBeNull());
});
