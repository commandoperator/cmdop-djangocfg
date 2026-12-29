/** `Array.findLast` without needing it: a host that compiles for ES2022 has no type for it, and Safari before 15.4 no function. */
export function findLast<T>(list: readonly T[], wanted: (item: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i] as T;
    if (wanted(item)) return item;
  }
  return undefined;
}
