import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './components/ui/accordion.tsx';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { Badge } from './components/ui/badge.tsx';
import {
  Card as ShadcnCard, CardContent, CardHeader, CardTitle,
} from './components/ui/card.tsx';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from './components/ui/table.tsx';
import { fromSmallestUnits } from './format.ts';

/** Aave-style headline band: the page's story in a few large numbers. */
/** Lightweight SVG trend card. No chart dependency; points are real indexed values. */
export function TrendCard({ title, value, change, points, hint }: {
  title: string;
  value: ReactNode;
  change?: string | null;
  points: number[];
  hint?: string;
}) {
  const width = 600;
  const height = 140;
  const pad = 4;
  const values = points.length ? points : [0, 0];
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const coords = values.map((point, index) => [
    pad + (index * (width - 2 * pad)) / Math.max(values.length - 1, 1),
    height - pad - ((point - min) / span) * (height - 2 * pad),
  ] as const);
  const line = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${width - pad} ${height - pad} L${pad} ${height - pad} Z`;
  const gradientId = `trend-${title.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  const last = coords[coords.length - 1];

  return (
    <ShadcnCard className="gap-0 py-4">
      <CardHeader className="px-5 pb-2">
        <div className="text-xs text-muted-foreground">{title}</div>
        <div className="flex items-baseline gap-2">
          <span className="text-[28px] font-semibold tracking-tight tabular-nums">{value}</span>
          {change && <span className="text-xs font-medium text-emerald-600">{change}</span>}
        </div>
      </CardHeader>
      <CardContent className="px-5">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`${title} trend`}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line key={fraction} x1={pad} x2={width - pad} y1={height * fraction} y2={height * fraction} stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 4" />
          ))}
          <path d={area} fill={`url(#${gradientId})`} className="text-primary" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" className="text-primary" />
          <circle cx={last[0]} cy={last[1]} r="3.5" className="fill-primary" />
        </svg>
        {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </ShadcnCard>
  );
}

export function StatBand({ title, description, stats }: {
  title: string;
  description?: string;
  stats: Array<{ label: string; value: ReactNode; hint?: string }>;
}) {
  return (
    <section className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-b pb-5">
      <div className="min-w-[220px]">
        <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 max-w-[380px] text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-wrap items-end justify-end gap-x-8 gap-y-3">
        {stats.map(({ label, value, hint }) => (
          <div key={label} className="min-w-[110px] text-right">
            <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{label}</div>
            <div className="mt-0.5 text-[26px] leading-tight font-semibold tracking-tight tabular-nums">{value}</div>
            {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}

export function PageShell({ title, subtitle, children }: {
  title: string; subtitle?: string; children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-[1440px] px-6 pt-10 pb-20">
      <h1 className="mb-1 text-[30px] font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mb-6 text-sm text-muted-foreground">{subtitle}</p>}
      {children}
    </main>
  );
}

/** Shared surface for every role card. Implemented with the shadcn Card. */
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <ShadcnCard className="mb-5 gap-0 py-5">
      {title && (
        <CardHeader className="px-5 pb-3.5">
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent className="px-5">{children}</CardContent>
    </ShadcnCard>
  );
}

export function DataTable({ headers, rows, empty, numericColumns = [], narrowCards = true }: {
  headers: string[];
  rows: ReactNode[][];
  empty?: ReactNode;
  numericColumns?: number[];
  /** Set false for ledgers that must stay a table on every screen width. */
  narrowCards?: boolean;
}) {
  const numeric = (index: number) => numericColumns.includes(index);

  const table = (
    <div className="overflow-x-auto">
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="border-b-0 hover:bg-transparent">
            {headers.map((h, i) => (
              <TableHead
                key={h}
                className={cn(
                  'h-9 px-3 text-[11px] font-semibold tracking-wider uppercase',
                  numeric(i) ? 'text-right' : 'text-left',
                )}
              >
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={`wide-${i}`}>
              {row.map((cell, j) => (
                <TableCell
                  key={j}
                  className={cn('px-3 py-2.5', numeric(j) && 'text-right font-medium tabular-nums')}
                >
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow><TableCell colSpan={headers.length} className="px-3 py-3">{empty ?? 'Nothing here yet.'}</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );

  if (!narrowCards) return table;

  return (
    <>
      <div className="ui-wide-only">{table}</div>
      <div className="ui-narrow-only">
        {rows.map((row, i) => (
          <div key={`narrow-${i}`} className="rounded-md border p-3">
            {row.map((cell, j) => (
              <div key={j} className="flex justify-between gap-2 py-1">
                <span className="text-[11px] text-muted-foreground">{headers[j]}</span>
                <span className={cn('text-right text-[13px]', numeric(j) && 'font-medium tabular-nums')}>{cell}</span>
              </div>
            ))}
          </div>
        ))}
        {!rows.length && <div className="p-3">{empty ?? 'Nothing here yet.'}</div>}
      </div>
    </>
  );
}

/** First thing a role sees: one sentence, one reason, one primary action. */
export function NextStep({ sentence, reason, action }: {
  sentence: string;
  reason?: string;
  action: ReactNode;
}) {
  return (
    <ShadcnCard className="mb-5 gap-0 border-muted bg-muted/40 p-4">
      <div className="mb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Next step</div>
      <p className="max-w-[720px] text-base">{sentence}</p>
      {reason && <p className="text-xs text-muted-foreground">{reason}</p>}
      <div className="mt-2">{action}</div>
    </ShadcnCard>
  );
}

/** Compact, at-a-glance label for the pool an invoice belongs to. */
export function PoolBadge({ label, address, deprecated }: {
  label: string;
  address: string;
  deprecated: boolean;
}) {
  return (
    <Badge
      variant="secondary"
      title={address}
      className={deprecated ? 'bg-muted text-muted-foreground' : 'bg-emerald-50 text-emerald-800'}
    >
      {deprecated ? 'Old: ' : 'Active: '}{label} ({address.slice(0, 8)}…)
    </Badge>
  );
}

/** Product header shared by all four apps. `children` is the wallet area. */
export function AppHeader({ title, role, network, children }: {
  title: string;
  role: string;
  network?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-center gap-3">
      <strong className="text-lg">{title}</strong>
      <Badge variant="secondary">{role}</Badge>
      {network && (
        <span className="text-xs text-muted-foreground">
          Network: <strong>{network.includes('Test') ? 'Testnet' : network}</strong>
        </span>
      )}
      {children && <div className="ms-auto">{children}</div>}
    </header>
  );
}

/** Thin at-a-glance strip under the header. */
export function StatusStrip({ items }: {
  items: Array<{ label: string; value: string; tone?: 'normal' | 'success' | 'warning' | 'danger' }>;
}) {
  const tone = {
    normal: 'text-muted-foreground', success: 'text-emerald-700',
    warning: 'text-amber-700', danger: 'text-red-700',
  };
  return (
    <div className="mb-5 flex flex-wrap gap-4 text-xs text-muted-foreground">
      {items.map((item) => (
        <span key={item.label} className={tone[item.tone ?? 'normal']}>
          {item.label}: <strong>{item.value}</strong>
        </span>
      ))}
    </div>
  );
}

/** Result or error placed next to the action that produced it. */
export function ActionResult({ message, tone = 'info', hash }: {
  message: string;
  tone?: 'info' | 'error' | 'success';
  hash?: string;
}) {
  if (!message) return null;
  return (
    <Alert variant={tone === 'error' ? 'destructive' : 'default'} role={tone === 'error' ? 'alert' : 'status'}>
      <AlertDescription className="text-xs">
        {message}
        {hash && (
          <>
            {' '}
            <a href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer" className="underline">
              View transaction
            </a>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}

/** Shadcn accordion disclosure for technical controls. */
export function Advanced({ label = 'Advanced', children }: { label?: string; children: ReactNode }) {
  return (
    <Accordion defaultValue={[]}>
      <AccordionItem value="advanced" className="rounded-md border px-3">
        <AccordionTrigger className="text-xs text-primary">{label}</AccordionTrigger>
        <AccordionContent className="pt-2">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

/** Empty state with orientation and one next step. */
export function EmptyState({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="p-3 text-muted-foreground">
      <strong className="block text-foreground">{title}</strong>
      <span className="mt-1 block text-xs">{hint}</span>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Human-readable 7dp amount with tabular figures. */
export function Amount({ value, digits = 4, emphasis = 'normal' }: {
  value: unknown;
  digits?: number;
  emphasis?: 'normal' | 'large';
}) {
  return (
    <span
      className={cn('tabular-nums', emphasis === 'large' ? 'text-[28px] font-semibold tracking-tight' : 'font-medium')}
    >
      {fromSmallestUnits(value, digits)}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    Repaid: 'bg-emerald-50 text-emerald-800',
    Defaulted: 'bg-red-50 text-red-800',
    Late: 'bg-amber-50 text-amber-800',
    Funded: 'bg-sky-50 text-sky-800',
    Verified: 'bg-violet-50 text-violet-800',
  };
  return <Badge variant="secondary" className={tone[status] ?? 'bg-muted text-muted-foreground'}>{status}</Badge>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <Alert className="mb-4 border-amber-200 bg-amber-50 text-amber-900">
      <AlertDescription className="text-xs">{children}</AlertDescription>
    </Alert>
  );
}
