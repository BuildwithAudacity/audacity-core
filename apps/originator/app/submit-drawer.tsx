'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@audacity/ui';
import { OriginatorActions } from './actions.tsx';
import type { PoolOption } from '@audacity/ui';

type FormProps = {
  pools: PoolOption[];
  registry: string;
  originator: string;
  rules: { minTenorDays: number; maxTenorDays: number };
  defaultPool: string;
};

const DrawerContext = createContext<() => void>(() => {});

export function useSubmitInvoiceDrawer() {
  return useContext(DrawerContext);
}

/** Hosts the submit form in a side drawer and exposes an opener to any action. */
export function SubmitInvoiceProvider({ children, form }: {
  children: ReactNode;
  form: FormProps;
}) {
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);

  return (
    <DrawerContext.Provider value={show}>
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto p-6 data-[side=right]:sm:max-w-2xl">
          <SheetHeader className="mb-8">
            <SheetTitle>Submit an invoice</SheetTitle>
            <SheetDescription>
              Register an invoice for your pool in three short steps.
            </SheetDescription>
          </SheetHeader>
          <OriginatorActions {...form} onDone={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </DrawerContext.Provider>
  );
}

export function SubmitInvoiceTrigger({ children, variant = 'primary' }: {
  children: ReactNode;
  variant?: 'primary' | 'outline' | 'ghost';
}) {
  const show = useSubmitInvoiceDrawer();
  return <Button variant={variant} onClick={show}>{children}</Button>;
}
