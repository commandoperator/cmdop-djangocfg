type Pixel = { x: number; y: number };

/** Retain the bends with the largest visible error, within the host's vertex budget. */
export function simplifyStroke(samples: readonly Pixel[], limit: number) {
  const last = samples.length - 1;
  if (last < 2) return [...samples];
  const keep = [0, last];
  const candidates: {
    index: number;
    error: number;
    start: number;
    end: number;
  }[] = [];
  function measure(start: number, end: number) {
    const a = samples[start]!,
      b = samples[end]!;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      length = dx * dx + dy * dy;
    let error = 4,
      index = -1; // Two CSS pixels of visible deviation.
    for (let i = start + 1; i < end; i++) {
      const p = samples[i]!,
        x = p.x - a.x,
        y = p.y - a.y;
      const t = length
        ? Math.min(1, Math.max(0, (x * dx + y * dy) / length))
        : 0;
      const distance = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (distance > error) {
        error = distance;
        index = i;
      }
    }
    if (index >= 0) candidates.push({ index, error, start, end });
  }
  measure(0, last);
  while (candidates.length && keep.length < limit) {
    candidates.sort((a, b) => a.error - b.error);
    const { index, start, end } = candidates.pop()!;
    keep.push(index);
    measure(start, index);
    measure(index, end);
  }
  return keep.sort((a, b) => a - b).map((i) => samples[i]!);
}
