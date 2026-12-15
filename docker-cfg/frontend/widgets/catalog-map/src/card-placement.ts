/** `tail`: where along the card, from its left edge, its pointer meets the pin. */
export type CardPlacement = { left: number; top: number; below: boolean; hidden: boolean; tail: number };

/**
 * Where a card sits next to a pin, in the map's own pixels: centred above the pin, or below it when the map has no
 * room above, and kept inside the map sideways. Hidden while the pin is outside the map.
 *
 * `pin` is the pin's coordinate point; `lift` and `drop` are how far above and below that point the pin's own marker
 * reaches.
 */
export function cardPlacement(
  pin: { x: number; y: number },
  card: { width: number; height: number },
  box: { width: number; height: number },
  lift: number,
  drop = 0,
  margin = 8,
): CardPlacement {
  const hidden = pin.x < 0 || pin.y < 0 || pin.x > box.width || pin.y > box.height;
  const half = card.width / 2;
  const left = Math.min(Math.max(pin.x, half + margin), Math.max(half + margin, box.width - half - margin)) - half;
  const above = pin.y - lift - margin - card.height;
  const below = above < margin && pin.y + drop + margin + card.height <= box.height - margin;
  const top = below ? pin.y + drop + margin : Math.max(margin, above);
  const tail = Math.min(Math.max(pin.x - left, 16), card.width - 16);
  return { left, top, below, hidden, tail };
}
