/**
 * Centralized config for the standalone docs site.
 *
 * Single source of truth for brand strings, the main product site URL, GitHub
 * links, and the Nextra shell options. Import from `@core/settings` instead of
 * hardcoding URLs in components or MDX.
 */

const GITHUB_ORG = 'https://github.com/commandoperator/cmdop-djangocfg';

export const DOCS_URL = 'https://djangocfg.cmdop.ai';
const CMDOP_SITE = 'https://cmdop.ai';

export const settings = {
  /** Brand / site identity. */
  app: {
    name: 'Django CFG',
    brand: 'Django CFG by CMDOP',
    title: 'Django CFG by CMDOP',
    titleTemplate: '%s — Django CFG by CMDOP',
    description:
      'Django CFG by CMDOP: typed Django configuration, API generation and a complete application development workspace.',
    /** This docs site. */
    docsUrl: DOCS_URL,
    socialImage: {
      url: new URL('/static/ogimage.png', DOCS_URL).href,
      type: 'image/png',
      width: 1770,
      height: 1194,
      alt: 'Django-CFG logo with a lightning bolt on a blue background',
    },
    /** The documentation site is also the framework homepage. */
    siteUrl: DOCS_URL,
  },

  // Public docs are independent of the optional customer runtime.
  site: {
    home: DOCS_URL,
    cmdop: CMDOP_SITE,
  },

  contact: {
    issues: `${GITHUB_ORG}/issues`,
    discussions: `${GITHUB_ORG}/discussions`,
  },

  nav: {
    getStarted: { label: 'Get started →', href: '/getting-started/installation' },
  },

  /** All GitHub links, derived from one org root. */
  github: {
    org: GITHUB_ORG,
    /** Main repo (editable docs live in the canonical frontend workspace). */
    repo: GITHUB_ORG,
    /** Base used by Nextra's "Edit this page on GitHub". */
    docsRepositoryBase: `${GITHUB_ORG}/tree/main/docker-cfg/frontend/apps/docs`,
  },

  /** Nextra <Layout> chrome. */
  shell: {
    editLink: 'Edit this page on GitHub',
    feedback: {
      content: 'Question? Give us feedback',
      labels: 'feedback',
    },
    defaultTheme: 'dark' as const,
    /** Force dark across the docs — light theme isn't designed for the navbar
        logo / chrome. Remove to re-enable the theme switcher. */
    forcedTheme: 'dark' as const,
  },

  /** <Head> theme colors. */
  theme: {
    backgroundColor: {
      dark: 'rgb(9, 9, 11)',
      light: 'rgb(250, 250, 250)',
    },
  },

  /** Footer link columns (Vercel-style). */
  footer: {
    columns: [
      {
        title: 'Documentation',
        links: [
          { label: 'Getting Started', href: '/getting-started' },
          { label: 'Configuration', href: '/configuration' },
          { label: 'Features', href: '/features' },
          { label: 'CLI Tools', href: '/cli' },
          { label: 'API Reference', href: '/api' },
        ],
      },
      {
        title: 'Frontend',
        links: [
          { label: 'Architecture', href: '/frontend/architecture' },
          { label: 'Data Layer', href: '/frontend/data-layer' },
          { label: 'Recipes', href: '/frontend/recipes/ui-components' },
          { label: 'DevOps', href: '/devops' },
          { label: 'Deployment', href: '/deployment' },
        ],
      },
      {
        title: 'Resources',
        links: [
          { label: 'Run the full stack', href: '/devops/quick-start' },
          { label: 'UI Components', href: '/frontend/recipes/ui-components' },
          { label: 'Blog', href: '/updates/blog' },
          { label: 'Changelog', href: '/updates/releases' },
        ],
      },
      {
        title: 'Company',
        links: [
          { label: 'GitHub', href: GITHUB_ORG },
          { label: 'CMDOP AI', href: CMDOP_SITE },
          { label: 'Contact', href: '/contact' },
          { label: 'Security', href: '/updates/security' },
        ],
      },
    ],
    copyright: `© ${new Date().getFullYear()} Django CFG by CMDOP. MIT Licensed.`,
  },
} as const;

export type Settings = typeof settings;
