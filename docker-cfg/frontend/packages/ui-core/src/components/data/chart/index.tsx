"use client"

/**
 * Chart foundation: the shadcn Base UI `chart.tsx` (MIT), adapted.
 *
 * Differences from upstream, on purpose:
 * - series colours are scoped CSS properties set through React's `style`, never CSS text built from the config;
 *   the `theme: { light, dark }` form still needs a `.dark` rule, so it keeps a `<style>`, but only after the key
 *   and the colour are checked (see `chartVariables` / `chartThemeCss`);
 * - the chart's keyboard focus stays visible (upstream hides it with `outline-hidden`);
 * - the tooltip is drawn with popover tokens instead of upstream's `cn-chart-tooltip` theme class;
 * - `ChartValues` is the accessible alternative: the same data as a table.
 */

import * as React from 'react';
import * as RechartsPrimitive from 'recharts';

import { cn } from '../../../lib/utils';

// Format: { THEME_NAME: CSS_SELECTOR }
const THEMES = { light: "", dark: ".dark" } as const

const INITIAL_DIMENSION = { width: 320, height: 200 } as const

export type ChartConfig = {
  [k in string]: {
    label?: React.ReactNode
    icon?: React.ComponentType
  } & (
    | { color?: string; theme?: never }
    | { color?: never; theme: Record<keyof typeof THEMES, string> }
  )
}

type ChartContextProps = {
  config: ChartConfig
}

const ChartContext = React.createContext<ChartContextProps | null>(null)

function useChart() {
  const context = React.useContext(ChartContext)

  if (!context) {
    throw new Error("useChart must be used within a <ChartContainer />")
  }

  return context
}

/** A series key becomes part of a CSS custom property name, so it is limited to these characters. */
const SAFE_KEY = /^[A-Za-z0-9_-]+$/
/** A colour may be any CSS colour expression (`var(--x)`, `color-mix(...)`, `hsl(...)`), but never leave its declaration. */
const UNSAFE_COLOR = /[;{}<>\\]/

const warned = new Set<string>()
function warnOnce(message: string) {
  if (process.env.NODE_ENV === "production" || warned.has(message)) return
  warned.add(message)
  console.warn(`[ui-core/chart] ${message}`)
}

function safeEntry(key: string, color: string | undefined): color is string {
  if (color === undefined || color === "") return false
  if (!SAFE_KEY.test(key)) {
    warnOnce(`series key "${key}" is skipped: use letters, digits, "-" or "_" only`)
    return false
  }
  if (UNSAFE_COLOR.test(color)) {
    warnOnce(`colour of series "${key}" is skipped: it contains one of ; { } < > \\`)
    return false
  }
  return true
}

/** `--color-<key>` for every series with a plain `color`, as React style properties. */
export function chartVariables(config: ChartConfig): Record<string, string> {
  const variables: Record<string, string> = {}
  for (const [key, item] of Object.entries(config)) {
    if (item.theme || !safeEntry(key, item.color)) continue
    variables[`--color-${key}`] = item.color as string
  }
  return variables
}

/** CSS for the series that use `theme: { light, dark }`; empty when there are none. */
export function chartThemeCss(id: string, config: ChartConfig): string {
  const themed = Object.entries(config).filter(([, item]) => item.theme)
  if (!themed.length) return ""
  const selector = `[data-chart="${id.replace(/[^A-Za-z0-9_-]/g, "")}"]`
  return Object.entries(THEMES)
    .map(([theme, prefix]) => {
      const lines = themed
        .map(([key, item]) => {
          const color = item.theme?.[theme as keyof typeof THEMES]
          return safeEntry(key, color) ? `  --color-${key}: ${color};` : null
        })
        .filter(Boolean)
      return lines.length ? `${prefix} ${selector} {\n${lines.join("\n")}\n}` : ""
    })
    .filter(Boolean)
    .join("\n")
}

function ChartContainer({
  id,
  className,
  children,
  config,
  style,
  initialDimension = INITIAL_DIMENSION,
  ...props
}: React.ComponentProps<"div"> & {
  config: ChartConfig
  children: React.ComponentProps<
    typeof RechartsPrimitive.ResponsiveContainer
  >["children"]
  /** Size used before the container is measured (first paint, server render). */
  initialDimension?: { width: number; height: number }
}) {
  const uniqueId = React.useId()
  const chartId = `chart-${(id ?? uniqueId).replace(/[^A-Za-z0-9_-]/g, "")}`

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          // Recharts 3.11 writes a tick's colour as an inline style (#666) and no longer nests the tick text in
          // `.recharts-cartesian-axis-tick` (upstream's selector): the rules target the `*-tick-value` text and are
          // `!important`, so ticks take the theme's muted-foreground. A label's colour: pass `fill`, not a class.
          "flex aspect-video min-w-0 justify-center text-xs [&_.recharts-cartesian-axis-tick-value]:fill-muted-foreground! [&_.recharts-polar-angle-axis-tick-value]:fill-muted-foreground! [&_.recharts-polar-radius-axis-tick-value]:fill-muted-foreground! [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-layer]:outline-hidden [&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-radial-bar-background-sector]:fill-muted [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border [&_.recharts-sector]:outline-hidden [&_.recharts-sector[stroke='#fff']]:stroke-transparent [&_.recharts-surface]:overflow-visible [&_.recharts-surface]:outline-hidden [&_.recharts-surface:focus-visible]:outline-2 [&_.recharts-surface:focus-visible]:outline-offset-2 [&_.recharts-surface:focus-visible]:outline-ring",
          className
        )}
        style={{ ...chartVariables(config), ...style }}
        {...props}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer
          minWidth={0}
          initialDimension={initialDimension}
        >
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  )
}

/** The `.dark` rule for `theme` series. Plain `color` series need no `<style>`: they are on the container's style. */
const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
  const css = chartThemeCss(id, config)
  if (!css) return null
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}

const ChartTooltip = RechartsPrimitive.Tooltip

// recharts 3 no longer types the injected content props on <Tooltip>; take them
// from TooltipContentProps instead (all optional: the element is created bare).
type TooltipInjectedProps = Partial<
  Pick<
    RechartsPrimitive.TooltipContentProps<
      RechartsPrimitive.TooltipValueType,
      string | number
    >,
    "active" | "payload" | "label" | "labelFormatter" | "formatter"
  >
>

function formatValue(value: unknown): string {
  if (typeof value === "number") return value.toLocaleString()
  if (Array.isArray(value)) return value.map(formatValue).join(" – ")
  return String(value)
}

function ChartTooltipContent({
  active,
  payload,
  className,
  indicator = "dot",
  hideLabel = false,
  hideIndicator = false,
  label,
  labelFormatter,
  labelClassName,
  formatter,
  color,
  nameKey,
  labelKey,
  valueFormatter,
  ref,
}: Omit<React.ComponentProps<"div">, "children"> &
  TooltipInjectedProps & {
    hideLabel?: boolean
    labelClassName?: string
    hideIndicator?: boolean
    indicator?: "line" | "dot" | "dashed"
    nameKey?: string
    labelKey?: string
    /** Formats the value only, keeping the row's indicator and label (`formatter` replaces the whole row). */
    valueFormatter?: (value: unknown, name: string) => React.ReactNode
  }) {
  const { config } = useChart()

  const tooltipLabel = React.useMemo(() => {
    if (hideLabel || !payload?.length) {
      return null
    }

    const [item] = payload
    const key = `${labelKey ?? item?.dataKey ?? item?.name ?? "value"}`
    const itemConfig = getPayloadConfigFromPayload(config, item, key)
    const value =
      !labelKey && typeof label === "string"
        ? (configAt(config, label)?.label ?? label)
        : itemConfig?.label

    if (labelFormatter) {
      return (
        <div className={cn("font-medium", labelClassName)}>
          {labelFormatter(value, payload)}
        </div>
      )
    }

    if (value == null || value === "") {
      return null
    }

    return <div className={cn("font-medium", labelClassName)}>{value}</div>
  }, [
    label,
    labelFormatter,
    payload,
    hideLabel,
    labelClassName,
    config,
    labelKey,
  ])

  if (!active || !payload?.length) {
    return null
  }

  const nestLabel = payload.length === 1 && indicator !== "dot"

  return (
    <div
      ref={ref}
      className={cn(
        "grid min-w-32 max-w-72 items-start gap-1.5 rounded-(--radius-popover) border border-border/50 bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-xl",
        className
      )}
    >
      {!nestLabel ? tooltipLabel : null}
      <div className="grid gap-1.5">
        {payload
          .filter((item) => item.type !== "none")
          .map((item, index) => {
            const key = `${nameKey ?? item.name ?? item.dataKey ?? "value"}`
            const itemConfig = getPayloadConfigFromPayload(config, item, key)
            const indicatorColor = color ?? item.payload?.fill ?? item.color

            return (
              <div
                key={index}
                className={cn(
                  "flex w-full flex-wrap items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground",
                  indicator === "dot" && "items-center"
                )}
              >
                {formatter && item?.value !== undefined && item.name ? (
                  formatter(item.value, item.name, item, index, item.payload)
                ) : (
                  <>
                    {itemConfig?.icon ? (
                      <itemConfig.icon />
                    ) : (
                      !hideIndicator && (
                        <div
                          className={cn(
                            "shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)",
                            {
                              "h-2.5 w-2.5": indicator === "dot",
                              "w-1": indicator === "line",
                              "w-0 border-[1.5px] border-dashed bg-transparent":
                                indicator === "dashed",
                              "my-0.5": nestLabel && indicator === "dashed",
                            }
                          )}
                          style={
                            {
                              "--color-bg": indicatorColor,
                              "--color-border": indicatorColor,
                            } as React.CSSProperties
                          }
                        />
                      )
                    )}
                    <div
                      className={cn(
                        "flex flex-1 justify-between gap-3 leading-none",
                        nestLabel ? "items-end" : "items-center"
                      )}
                    >
                      <div className="grid gap-1.5">
                        {nestLabel ? tooltipLabel : null}
                        <span className="text-muted-foreground">
                          {itemConfig?.label ?? item.name}
                        </span>
                      </div>
                      {item.value != null && (
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {valueFormatter
                            ? valueFormatter(item.value, key)
                            : formatValue(item.value)}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )
          })}
      </div>
    </div>
  )
}

const ChartLegend = RechartsPrimitive.Legend

function ChartLegendContent({
  className,
  hideIcon = false,
  payload,
  verticalAlign = "bottom",
  nameKey,
  ref,
}: React.ComponentProps<"div"> & {
  payload?: readonly RechartsPrimitive.LegendPayload[]
  verticalAlign?: "top" | "middle" | "bottom"
  hideIcon?: boolean
  nameKey?: string
}) {
  const { config } = useChart()

  if (!payload?.length) {
    return null
  }

  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-4 gap-y-1",
        verticalAlign === "top" ? "pb-3" : "pt-3",
        className
      )}
    >
      {payload
        .filter((item) => item.type !== "none")
        .map((item, index) => {
          const key = `${nameKey ?? item.dataKey ?? "value"}`
          const itemConfig = getPayloadConfigFromPayload(config, item, key)

          return (
            <div
              key={index}
              className="flex items-center gap-1.5 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-muted-foreground"
            >
              {itemConfig?.icon && !hideIcon ? (
                <itemConfig.icon />
              ) : (
                <div
                  className="h-2 w-2 shrink-0 rounded-[2px]"
                  style={{
                    backgroundColor: item.color,
                  }}
                />
              )}
              {itemConfig?.label ?? item.value}
            </div>
          )
        })}
    </div>
  )
}

/**
 * The accessible alternative to a chart: the same data as a table. `hidden` (default) keeps it for screen readers
 * only; `details` shows it to everyone behind a disclosure. A chart that only decorates (its numbers are already in
 * the text) should be `aria-hidden` and needs none.
 */
function ChartValues({
  data,
  x,
  series,
  caption,
  summary,
  mode = "hidden",
  config: configProp,
  valueFormat,
  xFormat,
  className,
}: {
  data: readonly Record<string, unknown>[]
  /** Key of the row label (the x axis, or the slice name of a pie). */
  x: string
  /** Series keys to show, in order. Default: every key of the config that appears in the data. */
  series?: readonly string[]
  /** What the table is, e.g. "Revenue and profit by month, USD". */
  caption: React.ReactNode
  /** Disclosure text in `details` mode, e.g. "Chart values". Defaults to the caption. */
  summary?: React.ReactNode
  mode?: "hidden" | "details"
  /** Labels; read from the surrounding ChartContainer when omitted. */
  config?: ChartConfig
  valueFormat?: (value: unknown, key: string) => React.ReactNode
  xFormat?: (value: unknown) => React.ReactNode
  className?: string
}) {
  const context = React.useContext(ChartContext)
  const config = configProp ?? context?.config ?? {}
  const keys =
    series ??
    Object.keys(config).filter(
      (key) => key !== x && data.some((row) => Object.hasOwn(row, key))
    )
  const cell = (value: unknown, key: string) =>
    value == null ? "—" : valueFormat ? valueFormat(value, key) : formatValue(value)

  const table = (
    <table className="w-full border-collapse text-left text-xs">
      <caption className={mode === "details" ? "sr-only" : undefined}>{caption}</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="px-2 py-1.5 font-medium text-muted-foreground">
            {configAt(config, x)?.label ?? x}
          </th>
          {keys.map((key) => (
            <th key={key} scope="col" className="px-2 py-1.5 text-right font-medium text-muted-foreground">
              {configAt(config, key)?.label ?? key}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.map((row, index) => (
          <tr key={index} className="border-b border-border/50 last:border-0">
            <th scope="row" className="px-2 py-1.5 font-normal">
              {xFormat ? xFormat(row[x]) : row[x] == null ? "—" : formatValue(row[x])}
            </th>
            {keys.map((key) => (
              <td key={key} className="px-2 py-1.5 text-right font-mono tabular-nums">
                {cell(row[key], key)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )

  if (mode === "hidden") {
    return (
      <div data-slot="chart-values" className={cn("sr-only", className)}>
        {table}
      </div>
    )
  }

  return (
    <details data-slot="chart-values" className={cn("text-xs", className)}>
      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {summary ?? caption}
      </summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-md border border-border">{table}</div>
    </details>
  )
}

/** Own keys only: a series called "constructor" or "toString" must not read Object.prototype. */
function configAt(config: ChartConfig, key: string) {
  return Object.hasOwn(config, key) ? config[key] : undefined
}

// Helper to extract item config from a payload.
function getPayloadConfigFromPayload(
  config: ChartConfig,
  payload: unknown,
  key: string
) {
  if (typeof payload !== "object" || payload === null) {
    return undefined
  }

  const payloadPayload =
    "payload" in payload &&
    typeof payload.payload === "object" &&
    payload.payload !== null
      ? payload.payload
      : undefined

  let configLabelKey: string = key

  if (
    key in payload &&
    typeof payload[key as keyof typeof payload] === "string"
  ) {
    configLabelKey = payload[key as keyof typeof payload] as string
  } else if (
    payloadPayload &&
    key in payloadPayload &&
    typeof payloadPayload[key as keyof typeof payloadPayload] === "string"
  ) {
    configLabelKey = payloadPayload[
      key as keyof typeof payloadPayload
    ] as string
  }

  return configAt(config, configLabelKey) ?? configAt(config, key)
}

export {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  ChartStyle,
  ChartValues,
}
