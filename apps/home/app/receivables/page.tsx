import { ReceivablesLanding } from '@audacity/ui';
import '@audacity/ui/receivables.css';

export const metadata = {
  title: 'Audacity Receivables',
  description: 'Get paid for today’s deliveries. Earn as they’re paid back.',
};

export default function ReceivablesPage() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600&family=Inter:wght@400;500&display=swap"
        rel="stylesheet"
      />
      <ReceivablesLanding />
    </>
  );
}
