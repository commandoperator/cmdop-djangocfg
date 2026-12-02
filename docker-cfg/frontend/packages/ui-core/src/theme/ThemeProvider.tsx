/**
 * ThemeProvider - Universal theme management
 *
 * Re-exports next-themes ThemeProvider with sensible defaults.
 * Supports light, dark, and system themes with localStorage persistence.
 *
 * Framework-agnostic: works in any React app (Electron, Vite, Next.js).
 *
 * @example
 * ```tsx
 * import { ThemeProvider } from '@djangocfg/ui-core/theme';
 *
 * <ThemeProvider
 *   attribute="class"
 *   defaultTheme="system"
 *   enableSystem
 * >
 *   {children}
 * </ThemeProvider>
 * ```
 */

'use client';

import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from 'next-themes';

import type { ThemeProviderProps as NextThemesProviderProps } from 'next-themes';

// Re-export types
export type Theme = 'light' | 'dark' | 'system';
export type ThemeProviderProps = NextThemesProviderProps;

/**
 * next-themes renders an inline anti-flash `<script>`. Only the server's copy ever runs; one React creates on the
 * client never executes, and React 19 reports it ("Encountered a script tag while rendering React component") on
 * every client-only mount (a Vite SPA, Storybook, a provider mounted after hydration). On the client it is marked
 * a data block, which React does not report; next-themes already sets `suppressHydrationWarning` on it, so the
 * attribute differing from the server's copy is not a hydration error.
 */
const CLIENT_SCRIPT_PROPS: ThemeProviderProps['scriptProps'] =
  typeof window === 'undefined' ? undefined : { type: 'application/json' };

/**
 * ThemeProvider wraps next-themes with sensible defaults
 */
export function ThemeProvider({
  children,
  attribute = 'class',
  defaultTheme = 'system',
  enableSystem = true,
  disableTransitionOnChange = true,
  scriptProps,
  ...props
}: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute={attribute}
      defaultTheme={defaultTheme}
      enableSystem={enableSystem}
      disableTransitionOnChange={disableTransitionOnChange}
      scriptProps={{ ...CLIENT_SCRIPT_PROPS, ...scriptProps }}
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}

/**
 * Hook to access theme context
 * Returns theme, setTheme, resolvedTheme, systemTheme, and themes
 */
export function useThemeContext() {
  const { theme, setTheme, resolvedTheme, systemTheme, themes } = useNextTheme();

  const toggleTheme = () => {
    // Toggle between light and dark (ignore system)
    const currentResolved = resolvedTheme || 'light';
    setTheme(currentResolved === 'light' ? 'dark' : 'light');
  };

  return {
    theme: theme as Theme | undefined,
    setTheme,
    resolvedTheme: resolvedTheme as 'light' | 'dark' | undefined,
    systemTheme: systemTheme as 'light' | 'dark' | undefined,
    themes,
    toggleTheme,
  };
}
