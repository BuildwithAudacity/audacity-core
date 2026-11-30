'use client';

import { useId, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  Card as ShadcnCard, CardContent, CardHeader,
} from './components/ui/card.tsx';
import {
  ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig,
} from './components/ui/chart.tsx';
import { fromSmallestUnits } from './format.ts';

export type TrendPoint = { date: string; value: number };

/** Shadcn/Recharts area chart with a hover tooltip, axes and a gradient fill. */
export function TrendCard({ title, value, detail, change, data, hint }: {
  title: string;
  value: ReactNode;
  detail?: ReactNode;
  change?: string | null;
  data: TrendPoint[];
  hint?: string;
}) {
  const config = { value: { label: title, color: 'var(--primary)' } } satisfies ChartConfig;
  const series = data.length ? data : [{ date: '', value: 0 }];
  const gradientId = `gradient-${useId().replace(/:/g, '')}`;

  return (
    <ShadcnCard className="gap-0 py-4">
      <CardHeader className="px-5 pb-2">
        <div className="text-xs text-muted-foreground">{title}</div>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[28px] font-semibold tracking-tight tabular-nums">{value}</span>
          {change && <span className="text-xs font-medium text-emerald-600">{change}</span>}
          {detail && <span className="w-full text-xs tabular-nums text-muted-foreground">{detail}</span>}
        </div>
      </CardHeader>
      <CardContent className="px-5">
        <ChartContainer config={config} className="h-44 w-full">
          <AreaChart data={series} margin={{ left: 4, right: 8, top: 8 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 4" />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={40}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(tick: number) => fromSmallestUnits(tick, 0)}
            />
            <ChartTooltip
              cursor
              content={
                <ChartTooltipContent
                  indicator="line"
                  formatter={(tooltipValue) => (
                    <>{fromSmallestUnits(tooltipValue, 2)} USDT</>
                  )}
                />
              }
            />
            <Area
              dataKey="value"
              type="natural"
              stroke="var(--color-value)"
              fill={`url(#${gradientId})`}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </AreaChart>
        </ChartContainer>
        {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </ShadcnCard>
  );
}
