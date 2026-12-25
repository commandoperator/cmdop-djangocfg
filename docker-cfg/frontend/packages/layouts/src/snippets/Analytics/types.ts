/**
 * Analytics Configuration Types
 *
 * Configuration for Google Analytics integration
 */

import type { Ga4Page, Ga4PrivacyOptions } from '@djangocfg/analytics';

export interface AnalyticsConfig {
  /** First-party ingest URL/path. For an explicitly admitted same-origin
   * API proxy, use /api/cfg/analytics/collect/. Omit to retain direct mode. */
  ingestPath?: string;
  /** Google Analytics tracking ID (e.g., 'G-XXXXXXXXXX') */
  googleTrackingId?: string;
  /** What Google is told instead of a page's path; null: nothing about that page. For addresses that open something for
   * whoever has them. Your own analytics keep the real path. Not used with `googlePrivacy`, which has `routes`. */
  googlePage?: Ga4Page;
  /** Opt in to consent-gated, explicitly projected Google measurement. */
  googlePrivacy?: Ga4PrivacyOptions;
}
