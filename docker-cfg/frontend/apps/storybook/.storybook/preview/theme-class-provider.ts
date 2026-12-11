import { useLayoutEffect, type ReactNode } from 'react';

export const canvasThemes = {
  light: { dark: false },
  dark: { dark: true },
};

/**
 * The addon owns selection, locked story globals and the toolbar. Its
 * class-name decorator applies a Storybook effect after the play lifecycle.
 * The JSX-provider strategy instead applies the class in the React layout commit.
 * Only the dark token is owned here; other document classes are preserved.
 * Do not mount the application's persistent ThemeProvider as a second writer.
 */
export function CanvasThemeClass({
  theme,
  children,
}: {
  theme: { dark: boolean };
  children?: ReactNode;
}) {
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme.dark);
  }, [theme.dark]);
  return children;
}
