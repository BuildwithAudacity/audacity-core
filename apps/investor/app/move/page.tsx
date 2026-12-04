import { Suspense } from 'react';
import { InvestorMoveView } from '../receivables/investor-move.tsx';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <InvestorMoveView />
    </Suspense>
  );
}
