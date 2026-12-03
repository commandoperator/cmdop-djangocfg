/**
 * Analytics Configuration Types
 *
 * Configuration for Google Analytics integration
 */

import type { Ga4PrivacyOptions } from '@djangocfg/analytics';

export interface AnalyticsConfig {
  /** Google Analytics tracking ID (e.g., 'G-XXXXXXXXXX') */
  googleTrackingId?: string;
  /** Opt in to consent-gated, explicitly projected Google measurement. */
  googlePrivacy?: Ga4PrivacyOptions;
}
