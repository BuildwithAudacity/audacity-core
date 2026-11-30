'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  Popover, PopoverContent, PopoverTrigger,
} from './components/ui/popover.tsx';

/** Pool name only; details and a copyable address live in the popover. */
export function PoolBadge({ label, address, deprecated, asset }: {
  label: string;
  address: string;
  deprecated: boolean;
  asset?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${deprecated ? 'text-muted-foreground' : 'text-emerald-700'}`}
          >
            <span className={`size-1.5 rounded-full ${deprecated ? 'bg-muted-foreground' : 'bg-emerald-500'}`} />
            {label}
          </button>
        }
      />
      <PopoverContent align="start" side="bottom" className="w-72 p-3">
        <p className="mb-2 text-[11px] font-medium text-muted-foreground">Pool details</p>
        <dl className="grid gap-2 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Status</dt>
            <dd>{deprecated ? 'Old contract' : 'Active'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Address</dt>
            <dd className="flex items-center gap-1 font-mono text-[11px]">
              {address.slice(0, 8)}…{address.slice(-4)}
              <button
                type="button"
                onClick={() => void copy()}
                aria-label="Copy pool address"
                className="inline-flex size-6 items-center justify-center rounded-md border hover:bg-muted"
              >
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              </button>
            </dd>
          </div>
          {asset && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Asset</dt>
              <dd>{asset}</dd>
            </div>
          )}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
