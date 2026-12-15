/** Further than this from the wanted start, the element is moved there; closer, the engine already started in place (hls.js `startPosition`). */
const START_TOLERANCE_S = 1;

/**
 * Where to move the element at its first metadata so the film starts at `wanted` seconds: null when nothing is wanted or it is already there.
 * The one rule behind both players' start (a resume, `?t=`, a copy switch, a failover to another node).
 */
export function startSeek(currentTime: number, wanted: number): number | null {
  if (!(wanted > 0)) return null;
  return Math.abs(currentTime - wanted) > START_TOLERANCE_S ? wanted : null;
}
