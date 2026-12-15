import type { CatalogMapPoint, CatalogMarker } from "./types";

/**
 * The points of a route through markers, in the order of `ids`. An id with no marker is skipped, and a stop repeated
 * back to back counts once, so a route always draws through the stops that are on the map. Fewer than two points: no
 * line.
 */
export function routePath(
  markers: readonly CatalogMarker[],
  ids: readonly string[],
): CatalogMapPoint[] {
  const byId = new Map(markers.map((marker) => [marker.id, marker]));
  const path: CatalogMapPoint[] = [];
  let last: string | undefined;
  for (const id of ids) {
    const marker = byId.get(id);
    if (!marker || id === last) continue;
    path.push({ latitude: marker.latitude, longitude: marker.longitude });
    last = id;
  }
  return path.length >= 2 ? path : [];
}
