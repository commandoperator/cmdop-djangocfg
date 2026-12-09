/**
 * Module state that must be one per page, even when a page loads this code twice: a host may import
 * `@djangocfg/widget-chat/core` as built JS (`dist/core.mjs`, the package's `import` condition) while the widget's own
 * entries use the TypeScript sources. Each slot lives on `globalThis` under a registered symbol, so both copies share it.
 */
export function sharedSlot<T>(name: string, create: () => T): T {
  const key = Symbol.for(`@djangocfg/widget-chat/${name}`);
  const g = globalThis as unknown as Record<symbol, T | undefined>;
  return (g[key] ??= create());
}
