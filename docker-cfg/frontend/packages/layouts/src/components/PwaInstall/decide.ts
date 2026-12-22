/** What the page can observe about the device, already reduced to booleans. */
export interface InstallFacts {
  /** Running as an installed app, or installed from here and not removed since. */
  installed: boolean;
  /** A coarse pointer: a phone or a tablet. */
  touch: boolean;
  /** The project also wants the offer on a computer. */
  desktop: boolean;
  /** Telegram, Instagram and other browsers inside an app: they can never install. */
  inApp: boolean;
  ios: boolean;
  /** The browser handed over its install dialog and it can still be opened. */
  native: boolean;
}

export type InstallRoute = 'none' | 'native' | 'ios-steps' | 'open-in-safari' | 'open-in-chrome';

/**
 * How, if at all, this visitor can install. The order matters: a browser inside an app never installs even when the
 * device could, and the browser's own dialog beats the iPhone steps because it does the work. An unknown browser gets
 * nothing rather than a promise it may not keep.
 */
export function classifyInstallRoute(facts: InstallFacts): InstallRoute {
  if (facts.installed || (!facts.touch && !facts.desktop)) return 'none';
  if (facts.inApp) return facts.ios ? 'open-in-safari' : 'open-in-chrome';
  if (facts.native) return 'native';
  return facts.ios ? 'ios-steps' : 'none';
}

/** The visitor's answers. */
export interface InstallMemory {
  /** Browser sessions, plus one more when a tab left open comes back after `VISIT_GAP_MS`. */
  visits: number;
  visitedAt?: number;
  dismissedAt?: number;
  /** How often the offer was turned down. */
  dismissals: number;
  /** "Don't show again". */
  never?: boolean;
  installedAt?: number;
}

export const EMPTY_MEMORY: InstallMemory = { visits: 0, dismissals: 0 };

/** Without it the second visit never comes on a phone, where a tab stays open for days. */
export const VISIT_GAP_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Turned down this often means no: the bar has no room for "Don't show again". */
export const MAX_DISMISSALS = 3;

export interface QuietPolicy {
  minVisits: number;
  cooldownDays: number;
}

/** May the offer appear by itself at `now`? A dismissal dated in the future (the clock was moved back) does not silence it. */
export function mayShow(memory: InstallMemory, policy: QuietPolicy, now: number): boolean {
  if (memory.installedAt !== undefined || memory.never || memory.dismissals >= MAX_DISMISSALS) return false;
  if (memory.visits < policy.minVisits) return false;
  if (memory.dismissedAt === undefined) return true;
  const elapsed = now - memory.dismissedAt;
  return elapsed < 0 || elapsed >= policy.cooldownDays * DAY_MS;
}

/** Any stored value as a memory; what is malformed reads as absent. */
export function parseMemory(raw: unknown): InstallMemory {
  if (typeof raw !== 'object' || raw === null) return EMPTY_MEMORY;
  const record = raw as Record<string, unknown>;
  const number = (field: string) => {
    const value = record[field];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  };
  return {
    visits: Math.max(0, Math.floor(number('visits') ?? 0)),
    dismissals: Math.max(0, Math.floor(number('dismissals') ?? 0)),
    visitedAt: number('visitedAt'),
    dismissedAt: number('dismissedAt'),
    installedAt: number('installedAt'),
    never: record.never === true ? true : undefined,
  };
}

/** `/checkout` matches that path and everything below it, with or without a locale in front; a RegExp sees the whole path. */
export function isHiddenOn(pathname: string, rules: readonly (string | RegExp)[] | undefined): boolean {
  if (!rules?.length) return false;
  const bare = pathname.replace(/^\/[a-z]{2}(-[A-Za-z]{2,4})?(?=\/|$)/, '') || '/';
  return rules.some((rule) => {
    if (typeof rule !== 'string') {
      rule.lastIndex = 0;
      return rule.test(pathname);
    }
    const base = rule.replace(/\/?\*?$/, '');
    return [pathname, bare].some((path) => path === (base || '/') || (base !== '' && path.startsWith(`${base}/`)));
  });
}
