/**
 * Analytics Configuration Types
 *
 * Configuration for Google Analytics integration
 */

import type { Ga4PrivacyOptions } from '@djangocfg/analytics';

export interface AnalyticsConfig {
  /** First-party ingest URL/path. For an explicitly admitted same-origin
   * API proxy, use /api/cfg/analytics/collect/. Omit to retain direct mode. */
  ingestPath?: string;
  /** Google Analytics tracking ID (e.g., 'G-XXXXXXXXXX') */
  googleTrackingId?: string;
  /** Opt in to consent-gated, explicitly projected Google measurement. */
  googlePrivacy?: Ga4PrivacyOptions;
}
