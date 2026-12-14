import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
import { polygon } from "@turf/helpers";
import { kinks } from "@turf/kinks";
import { maxBoundaryPoints, type CatalogMapPoint } from "./types";

export type SearchBoundary = ReturnType<typeof polygon>["geometry"];
type BoundaryResult =
  | { geometry: SearchBoundary; error?: undefined }
  | { error: string; geometry?: undefined };

export { maxBoundaryPoints } from "./types";

/** The map uses an open vertex list. The inventory query receives a closed GeoJSON ring. */
export function makeSearchBoundary(
  points: readonly CatalogMapPoint[],
): BoundaryResult {
  if (points.length < 3) return { error: "Add at least three points." };
  if (points.length > maxBoundaryPoints)
    return { error: "Use up to 64 points." };
  const ring = points.map((p) => [p.longitude, p.latitude] as [number, number]);
  if (
    ring.some(
      ([x, y]) =>
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        Math.abs(x) > 180 ||
        Math.abs(y) > 90,
    )
  )
    return { error: "Choose points on the map." };
  const longitudes = ring.map(([x]) => x);
  if (Math.max(...longitudes) - Math.min(...longitudes) >= 180)
    return {
      error: "Draw within one region away from the date line.",
    };
  if (new Set(ring.map((p) => p.join(","))).size !== ring.length)
    return { error: "Use a different position for each point." };
  for (const [i, b] of ring.entries()) {
    const a = ring[(i + ring.length - 1) % ring.length]!;
    const c = ring[(i + 1) % ring.length]!;
    const ax = a[0] - b[0],
      ay = a[1] - b[1],
      cx = c[0] - b[0],
      cy = c[1] - b[1];
    if (ax * cy === ay * cx && ax * cx + ay * cy > 0)
      return { error: "Draw edges that do not overlap." };
  }
  const geometry = polygon([[...ring, ring[0]!]]).geometry;
  if (kinks(geometry).features.length)
    return { error: "Draw edges that do not cross." };
  return { geometry };
}

export function boundaryContains(
  geometry: SearchBoundary,
  point: CatalogMapPoint,
) {
  return booleanPointInPolygon([point.longitude, point.latitude], geometry);
}
