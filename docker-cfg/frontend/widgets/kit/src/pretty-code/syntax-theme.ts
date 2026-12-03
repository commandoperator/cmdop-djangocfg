import { themes, type PrismTheme } from 'prism-react-renderer';

// Prism's syntax palette is a third-party theme definition, not a second
// surface palette. Keep the token assignments and typography, but adjust
// the colours that fail AA on the existing semantic --code surfaces.
function readable(theme: PrismTheme, overrides: Record<string, string>): PrismTheme {
  return {
    ...theme,
    styles: theme.styles.map(entry => {
      const style = { ...entry.style };
      if (style.color) style.color = overrides[style.color.toLowerCase()] ?? style.color;
      // A dimmed namespace can be nested inside any coloured token.
      // Do not reduce a readable foreground's effective contrast.
      if (style.opacity !== undefined) style.opacity = 1;
      return { ...entry, style };
    }),
  };
}

const light = readable(themes.github, {
  '#999988': '#5f6458',
  '#e3116c': '#a91451',
  '#36acaa': '#146d6c',
  '#00a4db': '#00658c',
  '#d73a49': '#b22835',
});
const dark = readable(themes.vsDark, {
  'rgb(0, 0, 128)': '#91a7ff',
  'rgb(100, 102, 149)': '#9b9cdb',
  '#808080': '#a0a0a0',
  'rgb(209, 105, 105)': '#df8888',
});

export const codePrismTheme = (mode: 'light' | 'dark'): PrismTheme =>
  mode === 'light' ? light : dark;
