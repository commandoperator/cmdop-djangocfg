# Chart gallery (Storybook only)

The complete shadcn/ui chart gallery, 70 examples, on our foundation: `@djangocfg/ui-core/chart` with the ui-core
`Card` and `Select`. Storybook: **Widgets / Charts / Gallery** (Area, Bar, Line, Pie, Radar, Radial, Tooltip).

These are examples to copy from, not exports: the folder is left out of the npm package (`"!src/gallery"` in
`package.json`). For a chart in a product, start from the ready charts in `@djangocfg/widget-charts/series`; take an
example from here when you need a form they don't cover (labels on bars, negative bars, step lines, custom ticks,
an interactive period switch, radial text and so on).

## Provenance

- Source: `shadcn-ui/ui` at `e6e247e855b0a72d056db5645541a39399ddf6da`, `apps/v4/registry/new-york-v4/charts/`, the
  same commit our foundation was compared against. MIT, notice in `LICENSE.shadcn.md`.
- `upstream.json` keeps each file's upstream path, Git blob id, SHA-256, size and what we changed.
- Every file keeps the upstream data, chart form and texts. All of them had imports pointed at ui-core; some had
  one more change, named in their first lines and in `upstream.json`:
  - `labelFormatter` gets a `ReactNode` (the Recharts type); the four date labels read `new Date(String(value))`.
  - Index access is checked (our `noUncheckedIndexedAccess`): `?.`, `!` on constant data, or an empty tick.
  - `chart-radar-label-custom` spread `verticalAnchor` (a Recharts tick prop) onto `<text>`, which React reports as
    an unknown attribute; it is left out. Its value labels get `fill-foreground`: SVG text is black by default,
    which is unreadable in dark mode.
  - Five files imported a component they never use; the import is removed.
  - `ChartLegend` takes no `className` in Recharts 3 (upstream passes one and it is dropped at runtime); the classes
    moved to `ChartLegendContent`, which renders the legend row.

## Tokens and label colours

Recharts 3.11 writes a label's colour as an inline style (its default is a grey `#808080`), so upstream's
`className="fill-…"` on `LabelList`, `Label` and the pie `label` has no effect here (upstream runs Recharts 3.8). Every
label colour is passed as `fill` instead. Text we draw ourselves (`<text>`, `<tspan>`) keeps its classes.

Upstream paints some text with `background` or `white`. Ours follows the token rules instead:

- Text on a series colour takes that colour's pair, `--chart-N-foreground` (`chart-bar-label-custom`). Where each
  slice or ring has its own colour, each label takes its own pair through a `LabelList` `content` function that
  returns a `<Label>` with the row's `fill` (`chart-pie-label-list`, `chart-radial-label`).
- A surface inside the chart that should match the card under it is `card`, not `background`
  (`chart-radial-text`, `chart-radial-shape`, the hollow dots of `chart-line-dots-custom`, which upstream wrote as
  `hsl(var(--background))`, an invalid colour with our full-colour tokens).

## Updating

Fetch the folder at a newer commit, diff it against the blob ids in `upstream.json`, re-apply the import rewrite and
the changes above, and update `upstream.json` and this commit hash.
