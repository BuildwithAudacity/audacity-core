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
  const selected = pools.find((p) => p.address === value);
  const known = Boolean(selected);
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
            {option.deprecated ? 'Old contract — do not use: ' : 'Active: '}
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
      {selected && (
        <p style={{ fontSize: 11, margin: '4px 0 0', color: selected.deprecated ? '#991b1b' : '#166534' }}>
          Using {selected.label} — {selected.deprecated ? 'old contract, do not use' : 'active pool'} ({selected.address.slice(0, 8)}…)
        </p>
      )}
      {showCustom && (
        <p style={{ fontSize: 11, margin: '4px 0 0', color: '#92400e' }}>
          Custom address — not in the active pool list. Only use this for testing.
        </p>
      )}
    </label>
  );
}
