import type { CatalogMapPoint, CatalogMarker } from "./types";

/**
 * The route with each leg bowed into a gentle arc: a quadratic curve whose control point sits off the leg's midpoint
 * by `bend` times its length, always to the same side, so consecutive legs read as one flowing line. Longitude is
 * scaled by the latitude, so arcs keep their shape away from the equator. `bend` 0 returns the points as given.
 */
export function curvedPath(points: readonly CatalogMapPoint[], bend: number, steps = 24): CatalogMapPoint[] {
  if (!bend || points.length < 2) return [...points];
  const out: CatalogMapPoint[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const scale = Math.cos((((a.latitude + b.latitude) / 2) * Math.PI) / 180) || 1;
    const dx = (b.longitude - a.longitude) * scale;
    const dy = b.latitude - a.latitude;
    const control = {
      x: (a.longitude * scale + b.longitude * scale) / 2 - dy * bend,
      y: (a.latitude + b.latitude) / 2 + dx * bend,
    };
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      const x = u * u * a.longitude * scale + 2 * u * t * control.x + t * t * b.longitude * scale;
      const y = u * u * a.latitude + 2 * u * t * control.y + t * t * b.latitude;
      out.push({ latitude: y, longitude: x / scale });
    }
  }
  return out;
}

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
