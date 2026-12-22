import type { PwaInstallCopy } from './i18n';

export type PwaInstallEvent = 'shown' | 'accepted' | 'declined' | 'dismissed' | 'never' | 'installed';

/** `BaseApp pwaInstall`: `true` for the defaults, or any of these. */
export interface PwaInstallConfig {
  /** `auto`: a bar at the bottom edge on a phone, a card in the corner from 768px. */
  variant?: 'auto' | 'bar' | 'card';
  /** What the app is called. Default: `<meta name="application-name">`, else `BaseApp project`. */
  name?: string;
  /** Icon URL. Default: the page's touch icon, else a download mark. */
  icon?: string;
  /** The visit it may first appear on. Default 2. */
  minVisits?: number;
  /** Milliseconds on the page before it appears. Default 8000. */
  delayMs?: number;
  /** Days of silence after it was closed. Default 14. */
  cooldownDays?: number;
  /** Also on a computer. Default true. */
  desktop?: boolean;
  /** Offer "Don't show again" where there is room. Default true. */
  allowNever?: boolean;
  /** Lifts it above the site's own bottom bar, as a CSS length. */
  offsetBottom?: string;
  /** Paths where it stays away, with everything below them: `['/checkout', '/call']`. */
  hideOn?: readonly (string | RegExp)[];
  /** Replace any word; `{{name}}` is the app's name. */
  messages?: Partial<PwaInstallCopy>;
  /** Called for every step. Default: the analytics of `BaseApp`, as `pwa_install_<event>`. */
  onEvent?: (event: PwaInstallEvent) => void;
}
