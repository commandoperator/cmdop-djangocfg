import { describe, expect, it } from "vitest";
import { distance, groupArea, metersPerPixel } from "./group-area";

describe("groupArea", () => {
  it("returns nothing for an empty group", () => {
    expect(groupArea([], 100)).toBeNull();
  });

  it("keeps the minimum radius for points at one place", () => {
    const area = groupArea(
      [
        { latitude: 25.05, longitude: -77.35 },
        { latitude: 25.05, longitude: -77.35 },
      ],
      500,
    );
    expect(area).toEqual({ latitude: 25.05, longitude: -77.35, radius: 500 });
  });

  it("holds every point with padding", () => {
    const points = [
      { latitude: 26.53, longitude: -78.7 },
      { latitude: 26.6, longitude: -78.3 },
      { latitude: 26.5, longitude: -78.9 },
    ];
    const area = groupArea(points, 10, 0.25)!;
    for (const point of points)
      expect(distance(area, point) * 1.25).toBeLessThanOrEqual(area.radius + 1e-6);
    expect(area.longitude).toBeCloseTo(-78.6);
  });
});

describe("distance", () => {
  it("measures one degree of latitude as about 111 km", () => {
    const d = distance(
      { latitude: 0, longitude: 0 },
      { latitude: 1, longitude: 0 },
    );
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });
});

describe("metersPerPixel", () => {
  it("halves at 60 degrees of latitude", () => {
    expect(metersPerPixel(1, 1000, 60)).toBeCloseTo(
      metersPerPixel(1, 1000, 0) / 2,
    );
  });
});
