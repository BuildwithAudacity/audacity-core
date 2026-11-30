'use client';

import type { ComponentProps } from 'react';
import { Button as ShadcnButton } from './components/ui/button.tsx';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'default' | 'sm';

const variants = {
  primary: 'default',
  outline: 'outline',
  ghost: 'ghost',
  danger: 'destructive',
} as const;

/** App-facing button keeps its four plain variants; the implementation is shadcn. */
export function Button({
  variant = 'outline',
  size = 'default',
  className = '',
  ...props
}: Omit<ComponentProps<typeof ShadcnButton>, 'variant' | 'size'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <ShadcnButton
      variant={variants[variant]}
      size={size === 'sm' ? 'sm' : 'default'}
      className={`ui-button ui-button-${variant} ${className}`.trim()}
      {...props}
    />
  );
}
