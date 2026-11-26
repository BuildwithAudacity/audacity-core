import type { Metadata } from 'next';
import { WalletProvider } from '@audacity/ui';
import './globals.css';

export const metadata: Metadata = {
  title: 'AudaCity Receivables',
  description: 'Freight receivables pool interface.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><WalletProvider>{children}</WalletProvider></body>
    </html>
  );
}
