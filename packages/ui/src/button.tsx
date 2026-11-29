'use client';

import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'default' | 'sm';

/** One button system for all four apps. Neutral by design; no accent colour. */
export function Button({
  variant = 'outline',
  size = 'default',
  className = '',
  style,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const base: React.CSSProperties = {
    borderRadius: 'var(--radius-control)',
    fontSize: size === 'sm' ? 12 : 13,
    padding: size === 'sm' ? '5px 9px' : '8px 14px',
    whiteSpace: 'nowrap',
    cursor: props.disabled ? 'not-allowed' : 'pointer',
    opacity: props.disabled ? 0.5 : 1,
    fontFamily: 'var(--font-sans)',
  };

  const variants: Record<ButtonVariant, React.CSSProperties> = {
    primary: {
      background: 'var(--accent-solid)',
      color: 'var(--accent-text)',
      border: '1px solid var(--accent-solid)',
    },
    outline: {
      background: 'var(--bg-surface)',
      color: 'var(--text-primary)',
      border: '1px solid var(--border)',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--text-secondary)',
      border: '1px solid transparent',
    },
    danger: {
      background: 'var(--danger-bg)',
      color: 'var(--danger-text)',
      border: '1px solid var(--border)',
    },
  };

  return (
    <button
      {...props}
      className={`ui-button ui-button-${variant} ${className}`.trim()}
      style={{ ...base, ...variants[variant], ...style }}
    />
  );
}
