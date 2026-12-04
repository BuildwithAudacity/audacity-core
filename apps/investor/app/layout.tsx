import type { Metadata } from 'next';
import { Suspense } from 'react';
import { WalletProvider } from '@audacity/ui';
import { InvestorProvider } from './receivables/investor-context.tsx';
import './globals.css';

export const metadata: Metadata = {
  title: 'Audacity Receivables — Investor',
  description: 'Freight receivables pool investor interface.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600&family=Inter:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <WalletProvider>
          <Suspense fallback={null}>
            <InvestorProvider>{children}</InvestorProvider>
          </Suspense>
        </WalletProvider>
      </body>
    </html>
  );
}
