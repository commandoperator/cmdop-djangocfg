import type { CatalogMarker } from "./types";

export type Viewport = {
  x: number;
  y: number;
  width: number;
  height: number;
  zoom: number;
};
export type DisplayMarker = CatalogMarker & {
  bucket?: true;
  spansLocations?: boolean;
};

export function projectMarkers(markers: readonly CatalogMarker[]) {
  return markers.map((marker) => {
    const latitude = Math.max(-85.051129, Math.min(85.051129, marker.latitude));
    const y =
      (1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2;
    return { marker, x: (marker.longitude + 180) / 360, y };
  });
}

// Keep half a viewport around the settled camera so a drag usually reveals pins
// immediately. Cells use world coordinates so their membership is stable on pan.
export function visibleMarkers(
  projected: ReturnType<typeof projectMarkers>,
  view: Viewport,
  singledOut?: string | null,
): DisplayMarker[] {
  const result: DisplayMarker[] = [];
  const bins = new Map<string, DisplayMarker>();
  const scale = (512 * 2 ** Math.floor(view.zoom)) / 48;
  const cx = view.x + view.width / 2;
  const cy = view.y + view.height / 2;
  for (const { marker, x, y } of projected) {
    const wrappedX = x + Math.round(cx - x);
    if (Math.abs(wrappedX - cx) > view.width || Math.abs(y - cy) > view.height)
      continue;
    if (marker.id === singledOut) {
      result.push(marker);
      continue;
    }
    const key = Math.floor(x * scale) + "/" + Math.floor(y * scale);
    const existing = bins.get(key);
    if (!existing) {
      bins.set(key, marker);
      continue;
    }
    const count = existing.count + marker.count;
    bins.set(key, {
      id: key,
      bucket: true,
      spansLocations:
        existing.spansLocations ||
        existing.latitude !== marker.latitude ||
        existing.longitude !== marker.longitude,
      count,
      label: String(count),
      group: existing.group === marker.group ? marker.group : "",
      latitude:
        existing.latitude +
        ((marker.latitude - existing.latitude) * marker.count) / count,
      longitude:
        existing.longitude +
        ((marker.longitude - existing.longitude) * marker.count) / count,
    });
  }
  return result.concat([...bins.values()]);
}

/** A native cluster may contain several locations, and a dense pin can represent a whole grid cell. */
export function coincidentGroups(
  members: readonly DisplayMarker[],
  inventory: readonly CatalogMarker[],
) {
  const first = members[0];
  if (
    !first ||
    members.some(
      (m) =>
        m.spansLocations ||
        m.latitude !== first.latitude ||
        m.longitude !== first.longitude,
    )
  )
    return [];
  if (members.length === 1 && (!first.bucket || first.group)) return [];
  const groups = new Set<string>();
  for (const marker of inventory) {
    if (
      marker.latitude === first.latitude &&
      marker.longitude === first.longitude &&
      marker.group
    )
      groups.add(marker.group);
  }
  return groups.size > 1 ? [...groups] : [];
}
