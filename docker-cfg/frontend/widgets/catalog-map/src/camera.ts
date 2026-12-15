import type { Camera, CatalogMapNavigation, CatalogMarker } from "./types";
import { projectMarkers } from "./density";

// The catalogue URL uses MapLibre's 512 CSS pixel world at zoom zero.
// MapKit expresses the same Mercator world as a unit square.
export function worldPerPixel(zoom: number) {
  return 1 / (512 * 2 ** zoom);
}

export function cameraZoom(width: number, projectedWidth: number) {
  return Math.log2(width / (512 * projectedWidth));
}

// Remove the largest gap around the globe to frame the shortest longitude arc.
export function resolveNavigation(
  command: CatalogMapNavigation,
  markers: readonly CatalogMarker[],
  width: number,
  height: number,
): Camera | null {
  if ("zoom" in command) return command;
  const ids = new Set(command.markerIds);
  const points = projectMarkers(markers.filter((marker) => ids.has(marker.id)));
  if (!points.length || width < 1 || height < 1) return null;
  const xs = points.map((point) => point.x).sort((a, b) => a - b);
  let west = xs[0]!;
  let gap = 1 + west - xs[xs.length - 1]!;
  let top = points[0]!.y;
  let bottom = top;
  for (let i = 0; i < points.length; i++) {
    const x = xs[i]!;
    if (i > 0 && x - xs[i - 1]! > gap) {
      gap = x - xs[i - 1]!;
      west = x;
    }
    top = Math.min(top, points[i]!.y);
    bottom = Math.max(bottom, points[i]!.y);
  }
  const span = Math.max(0, 1 - gap);
  const cx = (west + span / 2) % 1;
  const cy = (top + bottom) / 2;
  // Keep markers inside the controls and the price chips clear of the edges.
  const padding = Math.min(48, width / 4, height / 4);
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI,
    longitude: cx * 360 - 180,
    zoom: Math.min(
      command.maxZoom ?? 15,
      cameraZoom(width - 2 * padding, span),
      cameraZoom(height - 2 * padding, bottom - top),
    ),
  };
}

/** A map rectangle in MapKit's unit-square world. */
export type WorldRect = { x: number; y: number; width: number; height: number };

/**
 * Zoom `rect` by `factor` (above 1 zooms out) around the point at fractions `fx`, `fy` of its width and height, which
 * stays put on screen. Clamped between `minWidth` and the whole world.
 */
export function zoomRectAround(
  rect: WorldRect,
  factor: number,
  fx: number,
  fy: number,
  minWidth: number,
): WorldRect {
  const width = Math.min(1, Math.max(minWidth, rect.width * factor));
  const scale = width / rect.width;
  const height = rect.height * scale;
  const px = rect.x + fx * rect.width;
  const py = rect.y + fy * rect.height;
  return { x: px - fx * width, y: py - fy * height, width, height };
}

/** Pixels a wheel event scrolls, whatever unit it reports in. */
export function wheelPixels(deltaY: number, deltaMode: number, pageHeight: number) {
  return deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * pageHeight : deltaY;
}
