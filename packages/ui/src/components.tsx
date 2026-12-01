import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Info } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './components/ui/accordion.tsx';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { Badge } from './components/ui/badge.tsx';
import {
  Card as ShadcnCard, CardContent, CardHeader, CardTitle,
} from './components/ui/card.tsx';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from './components/ui/table.tsx';
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from './components/ui/tooltip.tsx';
import { fromSmallestUnits } from './format.ts';

/** Section heading outside the card, with the table card directly below it. */
export function TableSection({ title, description, actions, children }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mb-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      <ShadcnCard className="gap-0 py-4">{children}</ShadcnCard>
    </section>
  );
}

/** Small info icon with a hover/focus popup, so captions never disturb the numbers. */
export function StatHint({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex normal-case tracking-normal">
      <button
        type="button"
        aria-label={text}
        className="inline-flex size-4 items-center justify-center text-muted-foreground"
      >
        <Info className="size-3" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute top-full left-1/2 z-50 mt-1 w-max max-w-[240px] -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-left text-[11px] leading-snug font-normal text-popover-foreground opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

/** Aave-style headline band: the page's story in a few large numbers. */
export function StatBand({ title, description, stats }: {
  title: string;
  description?: string;
  stats: Array<{ label: string; value: ReactNode; detail?: ReactNode; hint?: string; dividerBefore?: boolean }>;
}) {
  return (
    <section className="mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-b pb-8">
      <div className="min-w-[220px]">
        <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-wrap items-end justify-end gap-x-8 gap-y-3">
        {stats.map(({ label, value, detail, hint, dividerBefore }) => (
          <div key={label} className="flex items-stretch gap-8">
            {dividerBefore && <span className="w-px shrink-0 self-stretch bg-border" aria-hidden="true" />}
            <div className="min-w-[110px] text-right">
              <div className="flex items-center justify-end gap-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                {label}
                {hint && <StatHint text={hint} />}
              </div>
              <div className="mt-0.5 text-[26px] leading-tight font-semibold tracking-tight tabular-nums">{value}</div>
              {detail && <div className="text-[11px] tabular-nums text-muted-foreground">{detail}</div>}
            </div>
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

export function DataTable({ headers, rows, empty, numericColumns = [], narrowCards = true, roomy = false, minWidth }: {
  headers: string[];
  rows: ReactNode[][];
  empty?: ReactNode;
  numericColumns?: number[];
  /** Set false for ledgers that must stay a table on every screen width. */
  narrowCards?: boolean;
  /** Generous cell padding for overview tables. */
  roomy?: boolean;
  /** Keep wide ledgers readable on narrow screens; the container scrolls. */
  minWidth?: number;
}) {
  const numeric = (index: number) => numericColumns.includes(index);

  const table = (
    <div className="overflow-x-auto">
      <Table className="text-[13px]" style={minWidth ? { minWidth } : undefined}>
        <TableHeader>
          <TableRow className="border-b-0 hover:bg-transparent">
            {headers.map((h, i) => (
              <TableHead
                key={h}
                className={cn(
                  roomy ? 'h-11 px-4' : 'h-9 px-3',
                  'text-[11px] font-semibold tracking-wider uppercase',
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
                  className={cn(roomy ? 'px-4 py-3.5' : 'px-3 py-2.5', numeric(j) && 'text-right font-medium tabular-nums')}
                >
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow><TableCell colSpan={headers.length} className={roomy ? 'px-4 py-4' : 'px-3 py-3'}>{empty ?? 'Nothing here yet.'}</TableCell></TableRow>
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
    <ShadcnCard className="mb-10 gap-0 border-muted bg-muted/40 p-4">
      <div className="mb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Next step</div>
      <p className="max-w-[720px] text-base">{sentence}</p>
      {reason && <p className="text-xs text-muted-foreground">{reason}</p>}
      <div className="mt-2">{action}</div>
    </ShadcnCard>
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
      <span className="text-xs font-medium text-muted-foreground">{role}</span>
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
    <div className="mb-8 flex flex-wrap gap-4 text-xs text-muted-foreground">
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
export function Advanced({ label = 'Advanced', children, className, triggerClassName }: {
  label?: string;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
}) {
  return (
    <Accordion defaultValue={[]} className={className}>
      <AccordionItem value="advanced" className="rounded-md border px-3">
        <AccordionTrigger className={cn('text-xs text-primary', triggerClassName)}>{label}</AccordionTrigger>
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
