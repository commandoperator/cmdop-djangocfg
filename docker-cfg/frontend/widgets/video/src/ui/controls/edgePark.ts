/**
 * "Cursor parked aside" (plan `player-controls-edge-hide`): when the viewer moves the mouse to an edge or corner of the player (or of the
 * screen in fullscreen) and leaves it there, the controls and the cursor go much sooner than the library's idle timer. Pure rules only
 * (no DOM, no timers): `edgeZone` says where the pointer is, `parkDelay` says whether the fast timer applies, `movedPastJitter` says
 * whether a move is real. The DOM side is `EdgeParkHide.tsx`.
 */

export const EDGE_PARK = {
  /** How long the pointer must rest in an edge zone before controls and cursor hide. The library's own idle is `idleMs` (fixed, 2 s). */
  dwellMs: 1000,
  /** The library's idle timeout (`@videojs/core` controls feature, not configurable); kept here only to document and test the gap. */
  idleMs: 2000,
  /** Edge band: this share of the smaller player side, clamped to the two pixel limits (a 1080p screen gives 43 px, a 640x360 box 24 px). */
  bandRatio: 0.04,
  bandMinPx: 24,
  bandMaxPx: 56,
  /** A move of at most this many px (hand tremor, sensor noise) is not a real move: it neither restarts the dwell nor wakes parked controls. */
  jitterPx: 4,
} as const;

export type EdgeParkConfig = typeof EDGE_PARK;

export type EdgeZone = 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  width: number;
  height: number;
}

/** Band width in px for a player box. */
export function bandPx(box: Box, cfg: EdgeParkConfig = EDGE_PARK): number {
  const raw = Math.min(box.width, box.height) * cfg.bandRatio;
  return Math.min(cfg.bandMaxPx, Math.max(cfg.bandMinPx, raw));
}

/** The edge zone a point (in the box's own coordinates) lies in, or null for the interior or a point outside the box. */
export function edgeZone(point: Point, box: Box, cfg: EdgeParkConfig = EDGE_PARK): EdgeZone | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const { x, y } = point;
  if (x < 0 || y < 0 || x > box.width || y > box.height) return null;
  const band = bandPx(box, cfg);
  const v = y <= band ? 'top' : y >= box.height - band ? 'bottom' : null;
  const h = x <= band ? 'left' : x >= box.width - band ? 'right' : null;
  if (v && h) return `${v}-${h}` as EdgeZone;
  return v ?? h;
}

export interface ParkFacts {
  zone: EdgeZone | null;
  /** The film is playing (paused keeps the controls by design). */
  playing: boolean;
  /** A menu or popover is open, or a seek or volume drag is going on. */
  busy: boolean;
  /** The pointer is over the control bar, a menu, a button or a slider: that area follows the normal timeout. */
  overUi: boolean;
  /** Keyboard focus is visibly inside the player: the controls stay for the keyboard user. */
  keyboardFocus: boolean;
}

/** The fast dwell in ms when the fast timer applies, else null (the library's normal idle timeout rules). */
export function parkDelay(facts: ParkFacts, cfg: EdgeParkConfig = EDGE_PARK): number | null {
  if (!facts.zone || !facts.playing || facts.busy || facts.overUi || facts.keyboardFocus) return null;
  return cfg.dwellMs;
}

/** True when the pointer moved far enough from `from` to count as a real move. */
export function movedPastJitter(from: Point, to: Point, cfg: EdgeParkConfig = EDGE_PARK): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > cfg.jitterPx;
}
