/**
 * Project SEO config for the shared `@nextra/seo-engine` toolkit.
 *
 * The engine (packages/seo-engine) is brand-agnostic and shared across all the
 * Nextra apps. This file is the ONLY per-project piece — keep all project
 * specifics (base URL, name) here, not inside the engine.
 */
import type { NextraSeoConfig } from '@nextra/seo-engine';
import { DOCS_URL } from './app/_core/settings';

const config: Partial<NextraSeoConfig> = {
  name: 'Django CFG by CMDOP',
  baseUrl: DOCS_URL,
  // contentDir / publicDir / outputDir default to content/ + public/ — fine here.
};

export default config;
