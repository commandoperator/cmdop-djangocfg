"use client"

// Adapted from shadcn/ui (MIT), apps/v4/registry/new-york-v4/charts/chart-radial-label.tsx at e6e247e8.
// Changes: imports point at @djangocfg/ui-core (card, select, chart foundation); each label takes the --chart-N-foreground of its ring (was fill-white with mix-blend-luminosity); label colour passed as fill (Recharts 3.11 writes it inline, so a class has no effect). See ../README.md.

import { TrendingUp } from "lucide-react"
import { Label, LabelList, RadialBar, RadialBarChart } from "recharts"

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@djangocfg/ui-core/components"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@djangocfg/ui-core/chart"

export const description = "A radial chart with a label"

const chartData = [
  { browser: "chrome", visitors: 275, fill: "var(--color-chrome)", onFill: "var(--chart-1-foreground)" },
  { browser: "safari", visitors: 200, fill: "var(--color-safari)", onFill: "var(--chart-2-foreground)" },
  { browser: "firefox", visitors: 187, fill: "var(--color-firefox)", onFill: "var(--chart-3-foreground)" },
  { browser: "edge", visitors: 173, fill: "var(--color-edge)", onFill: "var(--chart-4-foreground)" },
  { browser: "other", visitors: 90, fill: "var(--color-other)", onFill: "var(--chart-5-foreground)" },
]

const chartConfig = {
  visitors: {
    label: "Visitors",
  },
  chrome: {
    label: "Chrome",
    color: "var(--chart-1)",
  },
  safari: {
    label: "Safari",
    color: "var(--chart-2)",
  },
  firefox: {
    label: "Firefox",
    color: "var(--chart-3)",
  },
  edge: {
    label: "Edge",
    color: "var(--chart-4)",
  },
  other: {
    label: "Other",
    color: "var(--chart-5)",
  },
} satisfies ChartConfig

export function ChartRadialLabel() {
  return (
    <Card className="flex flex-col">
      <CardHeader className="items-center pb-0">
        <CardTitle>Radial Chart - Label</CardTitle>
        <CardDescription>January - June 2024</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 pb-0">
        <ChartContainer
          config={chartConfig}
          className="mx-auto aspect-square max-h-[250px]"
        >
          <RadialBarChart
            data={chartData}
            startAngle={-90}
            endAngle={380}
            innerRadius={30}
            outerRadius={110}
          >
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel nameKey="browser" />}
            />
            <RadialBar dataKey="visitors" background>
              <LabelList
                position="insideStart"
                dataKey="browser"
                fontSize={11}
                // Each ring has its own colour, so each label takes the text token of that colour.
                content={(props) => (
                  <Label
                    {...props}
                    className="capitalize"
                    fill={chartData[props.index ?? -1]?.onFill}
                  />
                )}
              />
            </RadialBar>
          </RadialBarChart>
        </ChartContainer>
      </CardContent>
      <CardFooter className="flex-col gap-2 text-sm">
        <div className="flex items-center gap-2 leading-none font-medium">
          Trending up by 5.2% this month <TrendingUp className="h-4 w-4" />
        </div>
        <div className="leading-none text-muted-foreground">
          Showing total visitors for the last 6 months
        </div>
      </CardFooter>
    </Card>
  )
}
