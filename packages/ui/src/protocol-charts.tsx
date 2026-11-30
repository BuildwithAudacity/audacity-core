'use client';

import { useMemo, useState } from 'react';
import { TrendCard, type TrendPoint } from './trend-card.tsx';
import { Button } from './button.tsx';
import { compactUsd, fromSmallestUnits } from './format.ts';

export type ChartInvoice = {
  id: string | number;
  issue_date: string | number;
  advance: string;
  repaid: string;
};

const RANGES = [
  { value: 'all', label: 'All time' },
  { value: '90', label: '90 days' },
  { value: '30', label: '30 days' },
] as const;

/** Client-side filter: changing range recomputes the charts without a page load. */
export function ProtocolCharts({ invoices }: { invoices: ChartInvoice[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('all');

  const { funding, repayments, fundedCount, repaidCount } = useMemo(() => {
    const latest = Math.max(0, ...invoices.map((i) => Number(i.issue_date) || 0));
    const windowSeconds = range === 'all' ? Infinity : Number(range) * 86_400;
    const scoped = invoices
      .filter((i) => windowSeconds === Infinity || latest - (Number(i.issue_date) || 0) <= windowSeconds)
      .sort((a, b) => (Number(a.issue_date) || 0) - (Number(b.issue_date) || 0));

    let advance = 0;
    let repaid = 0;
    const fundingPoints: TrendPoint[] = [];
    const repaymentPoints: TrendPoint[] = [];
    for (const invoice of scoped) {
      advance += Number(invoice.advance) || 0;
      repaid += Number(invoice.repaid) || 0;
      const date = new Date((Number(invoice.issue_date) || 0) * 1000).toLocaleDateString(undefined, {
        month: 'short', day: 'numeric',
      });
      fundingPoints.push({ date, value: advance });
      repaymentPoints.push({ date, value: repaid });
    }
    return {
      funding: fundingPoints,
      repayments: repaymentPoints,
      fundedCount: scoped.length,
      repaidCount: scoped.filter((i) => Number(i.repaid) > 0).length,
    };
  }, [invoices, range]);

  const lastValue = (points: TrendPoint[]) => points[points.length - 1]?.value ?? 0;

  return (
    <section className="mb-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight">Protocol</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Cumulative funding and repayments from indexed invoices.
          </p>
        </div>
        <div className="flex gap-1 rounded-md border p-1" role="group" aria-label="Time range">
          {RANGES.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={range === option.value ? 'primary' : 'ghost'}
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <TrendCard
          title="Funding advanced"
          value={compactUsd(lastValue(funding))}
          detail={`${fromSmallestUnits(lastValue(funding), 2)} USDT`}
          change={fundedCount ? `+${fundedCount} invoices this period` : null}
          data={funding}
          hint="Cumulative advance paid to originators over the selected period."
        />
        <TrendCard
          title="Repayments received"
          value={compactUsd(lastValue(repayments))}
          detail={`${fromSmallestUnits(lastValue(repayments), 2)} USDT`}
          change={repaidCount ? `+${repaidCount} repaid` : null}
          data={repayments}
          hint="Cumulative USDT repaid into the pools over the selected period."
        />
      </div>
    </section>
  );
}
