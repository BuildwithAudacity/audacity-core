'use client';

import type { ReactNode } from 'react';
import { ArrowUpRight, LayoutDashboard, ShieldCheck, UserRound, Wallet } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, SidebarRail, SidebarTrigger,
} from './components/ui/sidebar.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';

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

/** App shell for the public protocol view: role navigation lives in the sidebar. */
export function PublicShell({ children }: { children: ReactNode }) {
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
