'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AppShell } from '@audacity/ui';

/** Client wrapper so Next's Link can be handed to the shared sidebar. */
export function PublicAppShell({ children, indexerLag }: {
  children: ReactNode;
  indexerLag?: number;
}) {
  return (
    <AppShell role="Public" indexerLag={indexerLag} linkComponent={Link}>
      {children}
    </AppShell>
  );
}
