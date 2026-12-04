import { Suspense } from 'react';
import { OrgInvoiceView } from '../partner/org-invoice.tsx';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OrgInvoiceView />
    </Suspense>
  );
}
