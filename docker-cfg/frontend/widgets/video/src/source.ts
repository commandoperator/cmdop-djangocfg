/** Pure helpers about a source: no React, no DOM. */

/** `'9/16'`, `'0.5625'` or `'9:16'` as a number; 16/9 when unreadable. */
export function ratioOf(value: string): number {
  const [a, b] = value.split(/[/:]/).map((part) => Number(part.trim()))
  const r = b ? a! / b : a!
  return Number.isFinite(r) && r > 0 ? r : 16 / 9
}

export const isHlsUrl = (src: string): boolean => /\.m3u8(\?|#|$)/i.test(src)
