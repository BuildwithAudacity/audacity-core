'use client';

import { useState } from 'react';
import { Input } from './components/ui/input.tsx';
import { Label } from './components/ui/label.tsx';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from './components/ui/select.tsx';
import type { PoolOption } from './pools.ts';

const CUSTOM = '__custom__';

export function PoolSelect({
  pools,
  value,
  onChange,
  allowCustom = false,
  label = 'Pool',
}: {
  pools: PoolOption[];
  value: string;
  onChange: (address: string) => void;
  allowCustom?: boolean;
  label?: string;
}) {
  const [custom, setCustom] = useState('');
  const selected = pools.find((p) => p.address === value);
  const known = Boolean(selected);
  const showCustom = allowCustom && Boolean(value) && !known;
  const selectValue = showCustom ? CUSTOM : value;

  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Select
        value={selectValue}
        onValueChange={(next) => {
          if (next === null) return;
          if (next === CUSTOM) {
            setCustom('');
            onChange('');
          } else {
            onChange(next);
          }
        }}
      >
        <SelectTrigger className="w-full max-w-[420px]">
          <SelectValue>
            {selected
              ? `${selected.deprecated ? 'Old' : 'Active'}: ${selected.label} — ${selected.assetLabel ?? 'asset'} (${selected.address.slice(0, 8)}…)`
              : showCustom ? 'Custom contract address'
                : pools.length ? 'Choose a pool' : 'No pools available'}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {pools.map((option) => (
            <SelectItem key={option.address} value={option.address}>
              {option.deprecated ? 'Old contract — do not use: ' : 'Active: '}
              {option.label} — {option.assetLabel ?? 'asset'}
              {' ('}{option.asset.slice(0, 8)}… · pool {option.address.slice(0, 8)}…{')'}
            </SelectItem>
          ))}
          {allowCustom && <SelectItem value={CUSTOM}>Enter custom contract address…</SelectItem>}
        </SelectContent>
      </Select>
      {showCustom && (
        <Input
          value={custom}
          onChange={(e) => { setCustom(e.target.value); onChange(e.target.value); }}
          placeholder="C..."
          className="mt-1 max-w-[420px]"
        />
      )}
      {selected && (
        <p className="mt-1 text-[11px] text-emerald-700">
          Using {selected.label} — {selected.deprecated ? 'old contract, do not use' : 'active pool'} ({selected.address.slice(0, 8)}…)
        </p>
      )}
      {showCustom && (
        <p className="mt-1 text-[11px] text-amber-700">
          Custom address — not in the active pool list. Only use this for testing.
        </p>
      )}
    </div>
  );
}
