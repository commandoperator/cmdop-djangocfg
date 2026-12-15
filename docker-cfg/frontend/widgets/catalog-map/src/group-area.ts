import type { CatalogMapPoint } from "./types";

/** A circle on the map: centre and radius in metres. */
export type GroupArea = CatalogMapPoint & { radius: number };

const earthRadius = 6371008.8;

/** Great-circle distance in metres. */
export function distance(a: CatalogMapPoint, b: CatalogMapPoint): number {
  const toRad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * toRad;
  const dLng = (b.longitude - a.longitude) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * toRad) *
      Math.cos(b.latitude * toRad) *
      Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The circle drawn around a group: centred on the middle of its points' bounding box, wide enough to hold every point
 * plus `padding` (a share of the radius), and never narrower than `minRadius` metres, so a group of points at one
 * place still gets a ring around its marker.
 */
export function groupArea(
  points: readonly CatalogMapPoint[],
  minRadius: number,
  padding = 0.25,
): GroupArea | null {
  if (!points.length) return null;
  const latitudes = points.map((p) => p.latitude);
  const longitudes = points.map((p) => p.longitude);
  const center = {
    latitude: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
    longitude: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
  };
  const reach = Math.max(...points.map((p) => distance(center, p)));
  return { ...center, radius: Math.max(minRadius, reach * (1 + padding)) };
}

/** Metres covered by one screen pixel at `latitude`, for a map `mapWidth` world units wide shown in `pixels`. */
export function metersPerPixel(
  mapWidth: number,
  pixels: number,
  latitude: number,
): number {
  return (
    (mapWidth * 40075017 * Math.cos((latitude * Math.PI) / 180)) /
    Math.max(pixels, 1)
  );
}
