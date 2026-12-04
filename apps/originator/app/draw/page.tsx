import { Suspense } from 'react';
import { OrgDrawView } from '../partner/org-draw.tsx';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OrgDrawView />
    </Suspense>
  );
}
