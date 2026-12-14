import { expect, it } from "vitest";
import { simplifyStroke } from "./freehand";

it("keeps corners when a stroke returns to the first pixel", () => {
  const a = { x: 0, y: 0 },
    b = { x: 80, y: 0 },
    c = { x: 80, y: 90 };
  expect(simplifyStroke([a, { x: 40, y: 1 }, b, c, a], 64)).toEqual([
    a,
    b,
    c,
    a,
  ]);
});

it("fits a detailed stroke into the polygon budget without dropping its ends", () => {
  const samples = Array.from({ length: 1000 }, (_, x) => ({
    x,
    y: x % 2 ? 70 : 0,
  }));
  const points = simplifyStroke(samples, 64);
  expect(points).toHaveLength(64);
  expect(points[0]).toEqual(samples[0]);
  expect(points.at(-1)).toEqual(samples.at(-1));
});
