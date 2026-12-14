import { expect, it } from "vitest";
import { makeSearchBoundary, boundaryContains } from "./boundary";
import { filterExampleHomes } from "./fixtures/homes";
import { bali } from "./fixtures/markets";

const point = (longitude: number, latitude: number) => ({
  latitude,
  longitude,
});
it("closes a simple concave ring and includes homes on its edge", () => {
  const ring = [
    point(0, 0),
    point(2, 0),
    point(2, 2),
    point(1, 1),
    point(0, 2),
  ];
  const geometry = makeSearchBoundary(ring).geometry!;
  expect(geometry.coordinates[0]).toHaveLength(6);
  expect(boundaryContains(geometry, point(1, 1.5))).toBe(false);
  expect(boundaryContains(geometry, point(1, 0))).toBe(true);
  expect(boundaryContains(geometry, point(1, 0.5))).toBe(true);
});
it.each([
  [point(0, 0), point(1, 1)],
  [point(0, 0), point(2, 2), point(0, 2), point(2, 0)],
  [point(0, 0), point(0, 1), point(0, 2)],
  [point(0, 0), point(1, 1), point(0, 0)],
  [point(0, 0), point(0, NaN), point(1, 0)],
  [point(179, 0), point(-179, 1), point(178, 2)],
  Array.from({ length: 65 }, (_, i) => point(i, i)),
])("rejects an invalid draft", (...points) => {
  expect(makeSearchBoundary(points).error).toBeTruthy();
});

it("intersects the drawn area with the viewport and the buyer's inventory filters", () => {
  const boundary = makeSearchBoundary([
    point(115.24, -8.52),
    point(115.29, -8.52),
    point(115.27, -8.47),
  ]).geometry!;
  const filters = { area: "", beds: 2, bbox: null, boundary };
  expect(filterExampleHomes(bali, filters).map((h) => h.id)).toEqual([
    "garden",
  ]);
  expect(filterExampleHomes(bali, { ...filters, beds: 4 })).toEqual([]);
  expect(
    filterExampleHomes(bali, { ...filters, bbox: "115.13,-8.66,115.15,-8.63" }),
  ).toEqual([]);
  expect(
    filterExampleHomes(bali, { ...filters, boundary: null, area: "Ubud" }).map(
      (h) => h.id,
    ),
  ).toEqual(["garden", "terrace"]);
});
