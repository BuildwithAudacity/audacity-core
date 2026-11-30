'use client';

import type { ComponentType, ReactNode } from 'react';
import { ArrowUpRight, LayoutDashboard, Monitor, Moon, ShieldCheck, Sun, UserRound, Wallet } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger,
} from './components/ui/sidebar.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import { ButtonGroup } from './components/ui/button-group.tsx';
import { Button } from './button.tsx';
import { useTheme, type ThemeChoice } from './theme-control.tsx';

export type AppRole = 'Public' | 'Originator' | 'Admin' | 'Investor';

// Build-time public URLs. Next inlines NEXT_PUBLIC_* values at build time.
const PUBLIC_URL = process.env.NEXT_PUBLIC_PUBLIC_URL ?? 'http://localhost:3000';
const ORIGINATOR_URL = process.env.NEXT_PUBLIC_ORIGINATOR_URL ?? 'http://localhost:3012';
const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? 'http://localhost:3011';
const INVESTOR_URL = process.env.NEXT_PUBLIC_INVESTOR_URL ?? 'http://localhost:3013';

const protocol = [
  { label: 'Insights', href: PUBLIC_URL, icon: LayoutDashboard, role: 'Public', internal: true },
] as const;

const apps = [
  { label: 'Originator', href: ORIGINATOR_URL, icon: UserRound, role: 'Originator' },
  { label: 'Admin', href: ADMIN_URL, icon: ShieldCheck, role: 'Admin' },
  { label: 'Investor', href: INVESTOR_URL, icon: Wallet, role: 'Investor' },
] as const;

type LinkComponent = ComponentType<{ href: string; children?: ReactNode }>;

function NavLinks({ links, role, external = false, linkComponent: LinkComp }: {
  links: ReadonlyArray<{ label: string; href: string; icon: typeof LayoutDashboard; role?: AppRole; internal?: boolean }>;
  role: AppRole;
  external?: boolean;
  linkComponent?: LinkComponent;
}) {
  return (
    <SidebarMenu>
      {links.map(({ label, href, icon: Icon, role: linkRole, internal }) => (
        <SidebarMenuItem key={label}>
          <SidebarMenuButton
            isActive={linkRole === role}
            render={internal && role === 'Public' && LinkComp ? <LinkComp href="/" /> : <a href={href} />}
          >
            <Icon />
            <span className="group-data-[collapsible=icon]:hidden">{label}</span>
            {external && <ArrowUpRight className="ms-auto size-3.5 text-muted-foreground group-data-[collapsible=icon]:hidden" />}
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

const appearances: Array<{ value: ThemeChoice; label: string; Icon: typeof Sun }> = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

function AppearanceGroup() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="grid gap-1.5">
      <span className="px-2 text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden">Appearance</span>
      <ButtonGroup>
        {appearances.map(({ value, label, Icon }) => (
          <Button
            key={value}
            size="sm"
            variant={theme === value ? 'primary' : 'ghost'}
            aria-label={label}
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
          >
            <Icon />
          </Button>
        ))}
      </ButtonGroup>
    </div>
  );
}

/** Shared app shell: role navigation, connection status and appearance in one sidebar. */
export function AppShell({ role, children, indexerLag = 0, signingWallet, signingLabel = 'Signing wallet', wallet, linkComponent }: {
  role: AppRole;
  children: ReactNode;
  indexerLag?: number;
  signingWallet?: string;
  signingLabel?: string;
  wallet?: ReactNode;
  linkComponent?: LinkComponent;
}) {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarHeader className="flex-row items-center justify-between gap-2 px-4 py-3">
            <span className="text-sm font-semibold tracking-tight group-data-[collapsible=icon]:hidden">AudaCity</span>
            <SidebarTrigger />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Protocol</SidebarGroupLabel>
              <SidebarGroupContent><NavLinks links={protocol} role={role} linkComponent={linkComponent} /></SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Apps</SidebarGroupLabel>
              <SidebarGroupContent><NavLinks links={apps} role={role} external /></SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="px-2">
            <div className="mb-3 grid gap-2 group-data-[collapsible=icon]:hidden">
              <div className="flex items-center gap-2 px-2 text-[11px] text-muted-foreground">
                <span className={`size-1.5 rounded-full ${indexerLag <= 5 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                <span>
                  Indexer: <strong className="text-foreground">{indexerLag <= 5 ? 'up to date' : `${indexerLag} ledgers behind`}</strong>
                </span>
              </div>
            </div>
            <AppearanceGroup />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          {wallet || signingWallet ? (
            <header className="flex items-center justify-between gap-4 border-b px-6 py-4">
              <div className="min-[1100px]:hidden"><SidebarTrigger /></div>
              <div className="ms-auto flex flex-wrap items-center justify-end gap-4">
                {signingWallet && (
                  <span className="text-xs text-muted-foreground">
                    {signingLabel}: <strong className="text-foreground">{signingWallet.slice(0, 8)}…</strong>
                  </span>
                )}
                {wallet}
              </div>
            </header>
          ) : (
            <div className="px-6 pt-4 min-[1100px]:hidden"><SidebarTrigger /></div>
          )}
          <main className="mx-auto w-full max-w-[1440px] px-6 pt-10 pb-20">
            {children}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

export function PublicShell({ children, indexerLag, linkComponent }: {
  children: ReactNode;
  indexerLag?: number;
  linkComponent?: LinkComponent;
}) {
  return <AppShell role="Public" indexerLag={indexerLag} linkComponent={linkComponent}>{children}</AppShell>;
}
