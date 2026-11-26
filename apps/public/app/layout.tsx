import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AudaCity Receivables — Public Track Record',
  description: 'Public pool and originator track record from indexed onchain data.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
