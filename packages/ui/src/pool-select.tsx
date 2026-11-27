'use client';

import { useState } from 'react';

export interface PoolOption {
  address: string;
  label: string;
  asset: string;      // full asset contract address
  assetLabel?: string; // readable asset name
}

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
  const known = pools.some((p) => p.address === value);
  const showCustom = allowCustom && Boolean(value) && !known;
  const selectValue = showCustom ? CUSTOM : value;

  return (
    <label>
      {label}
      <select
        value={selectValue}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setCustom('');
            onChange('');
          } else {
            onChange(e.target.value);
          }
        }}
        style={{ width: '100%' }}
      >
        {!pools.length && !allowCustom && <option value="">No pools available</option>}
        {pools.map((option) => (
          <option key={option.address} value={option.address}>
            {option.label} — {option.assetLabel ?? 'asset'} ({option.asset.slice(0, 8)}…)
          </option>
        ))}
        {allowCustom && <option value={CUSTOM}>Enter custom contract address…</option>}
      </select>
      {showCustom && (
        <input
          value={custom}
          onChange={(e) => { setCustom(e.target.value); onChange(e.target.value); }}
          placeholder="C..."
          style={{ width: '100%', marginTop: 6 }}
        />
      )}
    </label>
  );
}
