# @djangocfg/widget-charts

Ready charts on the shadcn foundation (`./series`), plus small data visualisations: five charts and three indicators.

## Install

```bash
pnpm add @djangocfg/widget-charts @djangocfg/ui-core
```

| Subpath | What |
|---|---|
| `./series` | area, bar, line, pie, donut, radar, radial, mini chart and trend, on `@djangocfg/ui-core/chart` (Recharts) |
| `./activity-graph` | a GitHub-style contribution calendar |
| `./commit-graph` | a branch/merge graph beside a commit list |
| `./sparkline` | a bare trend line |
| `./smooth-line` | a monotone-cubic line with axes and points |
| `./gauge` | a single value on an arc |
| `./fps` | a live frame-rate readout |
| `./rating` | stars, read-only or interactive |
| `./status-indicator` | a dot with a state and a label |

Each of the others also exports a `Lazy*` wrapper. `./series` is not in the root barrel: it is the only part that
pulls Recharts.

## Series charts (`./series`)

```tsx
import { BarChart, Trend } from "@djangocfg/widget-charts/series";

<BarChart
  label="Visitors by month"
  data={rows}
  x="month"
  xLabel="Month"
  series={[{ key: "desktop", label: "Desktop" }, { key: "mobile", label: "Mobile" }]}
  stacked
/>
<Trend label="Revenue" value={45231} delta={0.2} period="vs last month" series={last8Weeks} />
```

- `label` is required: it is the chart's accessible name and the caption of its value table.
- `values`: `"hidden"` (default) is a table for screen readers only, `"details"` shows it behind a disclosure, and
  `false` is for a decorative chart.
- Colours default to the `--chart-1..5` tokens, so presets and dark mode apply. A series, a slice or a mini chart
  may set its own `color`: a token (`chart-1` … `chart-5`, `primary`, `success`, `warning`, `destructive`, `info`)
  or any CSS colour.

## Gallery (Storybook)

**Widgets / Charts / Gallery** holds the complete shadcn/ui chart gallery, 70 examples, on the ui-core foundation:
forms the ready charts don't cover (labels, negative bars, step lines, custom ticks, interactive period switch,
radial text, tooltip variants). Copy from it; it is not exported and not in the npm package. Provenance and the
small changes: [`src/gallery/README.md`](src/gallery/README.md).

## One colour vocabulary

`Sparkline`, `SmoothLine`, `MiniChart`, `Trend` and the series charts take the same tokens (`ChartColorToken`,
`CHART_COLOR_TOKENS`, `chartColor()` from the root or `./series`), so a sparkline in a table row and a chart beside it
draw in the same colour.

Which one to use for a small trend:

- `Sparkline`: plain SVG, no charting dependency, cheap enough for every row of a long table. No tooltip.
- `MiniChart` (`./series`): the same shape with an optional tooltip and a value table for screen readers; it pulls
  Recharts, so use it for a handful of charts, not hundreds.
- `SmoothLine`: a live stream that scrolls at a steady speed on a canvas (monitors, traffic). Recharts cannot do
  that, so it keeps its own engine.
- `loading` and `empty` keep the chart's size. Axis ticks thin out on a narrow chart, and the tooltip opens on tap.

## Why one package

They share a shape, not a library: each is a few hundred lines of SVG or canvas
over `@djangocfg/ui-core`'s palette, and none carries a charting dependency the
others would pay for. Eight packages of one file each would be worse for
everyone — the root barrel here costs nothing.

## Verify

```bash
pnpm --filter @djangocfg/widget-charts check-types test
```
