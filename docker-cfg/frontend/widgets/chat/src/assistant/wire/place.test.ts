import { describe, expect, it } from 'vitest';

import fixtures from './fixtures/steps-place.json' with { type: 'json' };
import { decodeFrame } from './frames';
import { placeOf } from './place';
import { decodeStep } from './trace';

describe('the recorded steps with a place', () => {
  it('decode to their places, though the detail of each is omitted', () => {
    const steps = fixtures.frames.map((frame) => {
      const decoded = decodeFrame(frame);
      return decoded?.type === 'trace_step' ? [decoded.step.meta.place, decoded.step.meta.errorCode] : null;
    });
    expect(steps).toEqual([
      [{ kind: 'search' }, undefined],
      [{ kind: 'search' }, undefined],
      [{ kind: 'site', name: 'example.com' }, undefined],
      [{ kind: 'site', name: 'docs.example.org', partial: true }, undefined],
      [{ kind: 'site', name: 'shop.example' }, 'not_opened'],
      [undefined, undefined],
    ]);
  });
});

describe('placeOf checks what it is given', () => {
  // MUTANT: draw whatever the server names -> a path, a token in a query or a password reaches the screen.
  it('a site is a host and nothing more', () => {
    for (const name of ['https://example.com', 'user:pw@example.com', 'example.com/orders/17', 'example.com?token=1', 'example.com:8080', 'пример.рф', 'example.com read by us']) expect(placeOf({ kind: 'site', name }), name).toEqual({ kind: 'site' });
    expect(placeOf({ kind: 'site', name: 'xn--e1afmkfd.xn--p1ai' })?.name).toBe('xn--e1afmkfd.xn--p1ai');
  });

  it('a long host keeps its end, a long title its beginning', () => {
    const host = placeOf({ kind: 'site', name: `${'login.bank.'.repeat(6)}evil.example` })?.name;
    expect(host).toHaveLength(40);
    expect(host).toMatch(/^….*evil\.example$/);
    expect(placeOf({ kind: 'site', name: host })?.name).toBe(host);
    const title = placeOf({ kind: 'document', name: 'Ä😀'.repeat(60) })?.name ?? '';
    expect([...title]).toHaveLength(80);
    expect(title).toMatch(/^Ä😀.*…$/u);
  });

  it('control and direction characters are taken out', () => {
    expect(placeOf({ kind: 'document', name: 'Order\u202e 2401\u0000\n' })?.name).toBe('Order 2401');
    expect(placeOf({ kind: 'site', name: 'example\u200b.com' })?.name).toBe('example.com');
  });

  it('keeps an unknown kind, drops what is no kind, and never fails', () => {
    expect(placeOf({ kind: 'calendar', name: 'May' })).toEqual({ kind: 'calendar', name: 'May' });
    for (const raw of [null, 'site', [], {}, { kind: 7 }, { kind: 'Site' }, { kind: 'a'.repeat(21) }]) expect(placeOf(raw)).toBeUndefined();
    expect(placeOf({ kind: 'site', name: 7, partial: 'yes' })).toEqual({ kind: 'site' });
    expect(decodeStep({ step_id: 's1', kind: 'tool', status: 'ok', place: 'nonsense' })?.meta).not.toHaveProperty('place');
  });
});
