/**
 * The settings menu has ONE Quality row. The engine's own (`QualityMenu`, Video.js levels: hosted HLS through hls.js) is the default; a player that knows
 * its heights another way (`ProgressivePlayer` over a progressive source's renditions) puts its own row in the same slot (`QualitySlot`) and the engine's is
 * not rendered at all. Before this the two sat side by side: the engine's was hidden only while the media store called it `unavailable`.
 */
export function qualityRow<T>(own: T | null | undefined, engine: T): T {
  return own ?? engine;
}
