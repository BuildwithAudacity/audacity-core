'use client';

import type { ReactNode } from 'react';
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

const protocol = [
  { label: 'Insights', href: '/', icon: LayoutDashboard, active: true },
];

const apps = [
  { label: 'Originator', href: 'http://localhost:3012', icon: UserRound },
  { label: 'Admin', href: 'http://localhost:3011', icon: ShieldCheck },
  { label: 'Investor', href: 'http://localhost:3013', icon: Wallet },
];

function NavLinks({ links, external = false }: {
  links: Array<{ label: string; href: string; icon: typeof LayoutDashboard; active?: boolean }>;
  external?: boolean;
}) {
  return (
    <SidebarMenu>
      {links.map(({ label, href, icon: Icon, active }) => (
        <SidebarMenuItem key={label}>
          <SidebarMenuButton isActive={active} render={<a href={href} />}>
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

/** App shell for the public protocol view: role navigation lives in the sidebar. */
export function PublicShell({ children, indexerLag = 0 }: { children: ReactNode; indexerLag?: number }) {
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
              <SidebarGroupContent><NavLinks links={protocol} /></SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Apps</SidebarGroupLabel>
              <SidebarGroupContent><NavLinks links={apps} external /></SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="px-2">
            <div className="mb-3 flex items-center gap-2 px-2 text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden">
              <span className={`size-1.5 rounded-full ${indexerLag <= 5 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>
                Indexer: <strong className="text-foreground">{indexerLag <= 5 ? 'up to date' : `${indexerLag} ledgers behind`}</strong>
              </span>
            </div>
            <AppearanceGroup />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          <main className="mx-auto w-full max-w-[1440px] px-6 pt-10 pb-20">
            <div className="mb-2 min-[1100px]:hidden"><SidebarTrigger /></div>
            {children}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
