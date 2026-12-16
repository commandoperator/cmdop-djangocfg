# Sparkline

Compact inline trend chart (line / area / bar). Plain SVG with no charting dependency, cheap enough for every row of a table. Resolves stroke + fill via `useThemeColor(color)`: a token, never a raw scale. Need a tooltip or a value table for screen readers? Use `MiniChart` from `@djangocfg/widget-charts/series`, which takes the same tokens.

```tsx
import { Sparkline } from '@djangocfg/widget-charts/sparkline';

<Sparkline data={[3, 5, 4, 7, 9, 8, 12]} variant="area" color="success" />
```

## Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `data` | `SparklineDatum[]` | — | `number` or `{ value, label? }`. Empty array renders nothing. |
| `variant` | `'line' \| 'area' \| 'bar'` | `'line'` | Visual style. |
| `color` | `ChartColorToken`: `'primary' \| 'success' \| 'warning' \| 'destructive' \| 'info' \| 'chart-1'` … `'chart-5'` | `'primary'` | Theme colour: a status colour or a series colour. |
| `width` | `number` | `120` | SVG width. |
| `height` | `number` | `32` | SVG height. |
| `strokeWidth` | `number` | `1.5` | Line stroke (ignored for `bar`). |
| `showEndpoint` | `boolean` | `true` | Filled dot at latest point. |
| `showBaseline` | `boolean` | `false` | Dashed average line. |
| `ariaLabel` | `string` | — | Accessible label. |

Storybook: `apps/storybook/stories/ui-tools/visual/Sparkline.stories.tsx`

---

Adapted from jalcoui (MIT).
