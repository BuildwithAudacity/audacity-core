'use client';

import { useState } from 'react';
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
          <option key={option.address} value={option.address} title={option.address}>
            {option.deprecated ? 'OLD (do not use): ' : ''}
            {option.label} — {option.assetLabel ?? 'asset'}
            {' ('}{option.asset.slice(0, 8)}… · pool {option.address.slice(0, 8)}…{')'}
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
