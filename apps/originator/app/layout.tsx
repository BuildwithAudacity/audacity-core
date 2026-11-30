import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { cn } from '@/lib/utils';
import { ThemeProvider, TooltipProvider, WalletProvider } from '@audacity/ui';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'AudaCity Receivables',
  description: 'Freight receivables pool interface.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans', inter.variable)}>
      <body><TooltipProvider><ThemeProvider><WalletProvider>{children}</WalletProvider></ThemeProvider></TooltipProvider></body>
    </html>
  );
}
