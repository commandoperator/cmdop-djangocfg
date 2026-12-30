/**
 * Analytics Configuration Types
 *
 * Configuration for Google Analytics integration
 */

import type { Ga4Page, Ga4PrivacyOptions, VisitOptions } from '@djangocfg/analytics';

export interface AnalyticsConfig {
  /** First-party ingest URL/path. For an explicitly admitted same-origin
   * API proxy, use /api/cfg/analytics/collect/. Omit to retain direct mode. */
  ingestPath?: string;
  /** What the browser remembers of the visit (how the person came, pages, active time), for `readVisit()` of a form, for the chat and for
   * error reports. On by default; it sends nothing by itself. `{ private: [/^\/shared\//] }` leaves out more addresses, `false` switches it off. */
  visit?: boolean | VisitOptions;
  /** Google Analytics tracking ID (e.g., 'G-XXXXXXXXXX') */
  googleTrackingId?: string;
  /** What Google is told instead of a page's path; null: nothing about that page. For addresses that open something for
   * whoever has them. Your own analytics keep the real path. Not used with `googlePrivacy`, which has `routes`. */
  googlePage?: Ga4Page;
  /** 'interaction': Google hears of a visit only once a person has used the page or read it for `googleVisibleSeconds`. Keeps
   * out robots that open pages and leave at once. Your own analytics record every visit as before. Not used with `googlePrivacy`. */
  googleSendAfter?: 'interaction';
  /** With `googleSendAfter`: so many seconds with the page in sight count as well. 10 by default, 0 for never. */
  googleVisibleSeconds?: number;
  /** Count a browser that a program drives too (`navigator.webdriver`: Playwright, Puppeteer). Off by default: your own checks of the site are no visitors.
   * For a test that looks at what is sent. */
  countAutomated?: boolean;
  /** Opt in to consent-gated, explicitly projected Google measurement. */
  googlePrivacy?: Ga4PrivacyOptions;
}
