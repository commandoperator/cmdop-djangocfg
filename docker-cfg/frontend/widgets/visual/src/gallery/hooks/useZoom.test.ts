import { describe, expect, it } from 'vitest';

import { INITIAL_ZOOM, clampPan, pinchFactor, zoomAround } from './useZoom';

const box = { width: 800, height: 600 };
const limits = { min: 1, max: 3 };

describe('zoomAround', () => {
  it('keeps the point under the pointer where it was', () => {
    const point = { x: 200, y: -100 };
    const next = zoomAround(INITIAL_ZOOM, 2, point, box, limits);
    // Screen position of the content point under `point`: s·(c + t), with c = point / s0 − t0.
    const c = { x: point.x / 1 - 0, y: point.y / 1 - 0 };
    expect(next.scale).toBe(2);
    expect(2 * (c.x + next.x)).toBeCloseTo(point.x);
    expect(2 * (c.y + next.y)).toBeCloseTo(point.y);
  });

  it('lands exactly on fit when zooming out to or below it', () => {
    const zoomed = zoomAround(INITIAL_ZOOM, 2.5, { x: 100, y: 100 }, box, limits);
    expect(zoomAround(zoomed, 1.02, { x: 0, y: 0 }, box, limits)).toEqual(INITIAL_ZOOM);
    expect(zoomAround(zoomed, 0.5, { x: 0, y: 0 }, box, limits)).toEqual(INITIAL_ZOOM);
  });

  it('stops at the maximum scale', () => {
    expect(zoomAround(INITIAL_ZOOM, 9, { x: 0, y: 0 }, box, limits).scale).toBe(3);
  });
});

describe('clampPan', () => {
  it('never lets the picture leave its frame', () => {
    // At 2× the picture may move half the box each way: translate × scale ≤ size · (s − 1) / 2.
    const { x, y } = clampPan(10_000, -10_000, 2, box);
    expect(2 * x).toBeCloseTo((box.width * (2 - 1)) / 2);
    expect(2 * y).toBeCloseTo((-box.height * (2 - 1)) / 2);
  });

  it('centres the picture at fit', () => {
    expect(clampPan(50, 50, 1, box)).toEqual({ x: 0, y: 0 });
  });
});

describe('pinchFactor', () => {
  it('zooms in when the trackpad pinch opens and out when it closes', () => {
    expect(pinchFactor(-10)).toBeGreaterThan(1);
    expect(pinchFactor(10)).toBeLessThan(1);
    expect(pinchFactor(10) * pinchFactor(-10)).toBeCloseTo(1);
  });

  it('brings a 2× zoom back to fit within one ordinary pinch-out', () => {
    let state = zoomAround(INITIAL_ZOOM, 2, { x: 0, y: 0 }, box, limits);
    for (let i = 0; i < 10 && state.scale > 1; i++) {
      state = zoomAround(state, state.scale * pinchFactor(8), { x: 0, y: 0 }, box, limits);
    }
    expect(state).toEqual(INITIAL_ZOOM);
  });
});
