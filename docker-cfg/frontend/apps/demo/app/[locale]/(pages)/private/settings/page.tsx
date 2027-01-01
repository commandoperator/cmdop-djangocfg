'use client';

import { useThemeContext } from '@djangocfg/ui-core/theme';
import { useChangeLocale, useLocale } from '@djangocfg/nextjs/i18n/client';

import { McpSetupButton } from '@djangocfg/widget-mcp';

import { languages, useAppTranslations } from '@i18n';

/** The MCP setup pill: only where the server serves the public profile (DEMO__PUBLIC_MCP). */
const PUBLIC_MCP = process.env.NEXT_PUBLIC_DEMO_PUBLIC_MCP === 'true';

const THEMES = ['light', 'dark', 'system'] as const;

export default function SettingsPage() {
  const { app } = useAppTranslations();
  const { theme, setTheme } = useThemeContext();
  const locale = useLocale();
  const changeLocale = useChangeLocale(languages);

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">{app('settings.title')}</h1>
      </header>

      {PUBLIC_MCP && (
        <div className="rounded-2xl border border-border bg-card p-6 space-y-3">
          <p className="text-sm font-medium text-foreground">Connect your AI agent</p>
          <McpSetupButton />
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card p-6 space-y-6">
        <fieldset>
          <legend className="text-sm font-medium text-foreground mb-3">{app('settings.theme')}</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`rounded-full px-4 py-1.5 text-sm border transition-colors ${
                  theme === t
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:bg-secondary/50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-foreground mb-3">{app('settings.language')}</legend>
          <div className="flex flex-wrap gap-2">
            {languages.languages.map(({ code, name }) => (
              <button
                key={code}
                type="button"
                onClick={() => changeLocale(code)}
                className={`rounded-full px-4 py-1.5 text-sm border transition-colors ${
                  locale === code
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:bg-secondary/50'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
