// The app's frame, copied from Campaign Forge's: a collapsible sidebar (Ctrl+B), a sheet on a
// phone, and the top bar with the switcher. Auth is stripped: Stefan, Owner is always signed in.
// The top bar also holds the shared scope (period, compare, source).
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  LayoutGrid,
  Link2Off,
  List,
  PanelLeft,
  PanelLeftClose,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

import { UNLINKED, type Client } from "./data";
import { keep, useClientOnPage } from "./scope";
import { ScopeBar } from "./scope-bar";
import { Switcher } from "./switcher";

const APP_NAME = "Leads Dashboard";
const ME = { name: "Stefan", role: "Owner" };

const RAIL = {
  className:
    "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring",
  activeProps: { className: "bg-primary text-primary-foreground shadow-sm" },
  inactiveProps: {
    className: "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  },
};

type OnPick = (() => void) | undefined;

function RailLink({
  to,
  params,
  icon: Icon,
  onPick,
  exact,
  children,
}: {
  to: string;
  params?: Record<string, string>;
  icon: LucideIcon;
  onPick: OnPick;
  exact?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to={to as any}
      params={params as any}
      search={keep as any}
      onClick={onPick}
      activeOptions={{ exact, includeSearch: false }}
      {...RAIL}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{children}</span>
    </Link>
  );
}

function Pages({ client, onPick }: { client: Client | null; onPick: OnPick }) {
  if (!client) {
    return (
      <>
        <RailLink to="/" icon={LayoutGrid} onPick={onPick} exact>
          Overview
        </RailLink>
        <RailLink to="/clients" icon={Users} onPick={onPick} exact>
          Clients
        </RailLink>
        <RailLink to="/unlinked" icon={Link2Off} onPick={onPick}>
          <span className="flex items-center justify-between">
            Unlinked
            <span className="text-xs font-normal opacity-70">{UNLINKED.length}</span>
          </span>
        </RailLink>
        <RailLink to="/settings" icon={Settings} onPick={onPick}>
          Settings
        </RailLink>
      </>
    );
  }
  const params = { client: client.id };
  return (
    <>
      <p className="truncate px-2.5 pb-1 pt-2 text-xs font-medium text-sidebar-foreground">{client.name}</p>
      <RailLink to="/clients/$client" params={params} icon={LayoutGrid} onPick={onPick} exact>
        Overview
      </RailLink>
      <RailLink to="/clients/$client/leads" params={params} icon={List} onPick={onPick}>
        Leads
      </RailLink>
      <RailLink to="/clients/$client/activity" params={params} icon={Activity} onPick={onPick}>
        Activity
      </RailLink>
    </>
  );
}

function SidebarContent({ client, onPick }: { client: Client | null; onPick?: OnPick }) {
  return (
    <>
      <Link
        to="/"
        search={keep as any}
        onClick={onPick}
        className="flex h-[4.5rem] shrink-0 items-center pl-14 pr-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
      >
        <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">{APP_NAME}</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-1" aria-label="Main">
        <Pages client={client} onPick={onPick} />
      </nav>
      <div className="flex shrink-0 items-center gap-3 border-t border-sidebar-border p-4">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          aria-hidden
        >
          S
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{ME.name}</span>
          <span className="block truncate text-xs text-sidebar-foreground">{ME.role}</span>
        </span>
      </div>
    </>
  );
}

function SidebarToggle({ shown, onToggle, className }: { shown: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button
      size="icon"
      variant="ghost"
      className={cn("h-9 w-9 text-muted-foreground hover:text-foreground", className)}
      aria-pressed={shown}
      aria-label="Toggle sidebar"
      title="Toggle sidebar (Ctrl+B)"
      onClick={onToggle}
    >
      {shown ? <PanelLeftClose aria-hidden /> : <PanelLeft aria-hidden />}
    </Button>
  );
}

export function Frame({ children }: { children: ReactNode }) {
  const client = useClientOnPage();
  const phone = useIsMobile();
  const [shown, setShown] = useState(true);
  const [openOnPhone, setOpenOnPhone] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });

  const toggle = useCallback(() => {
    if (phone) {
      setOpenOnPhone((o) => !o);
      return;
    }
    setShown((was) => !was);
  }, [phone]);

  const closeOnPhone = useCallback(() => setOpenOnPhone(false), []);
  useEffect(() => setOpenOnPhone(false), [path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "b" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const wide = shown && !phone;
  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-out md:block",
          shown ? "w-60 border-r border-sidebar-border" : "invisible w-0",
        )}
      >
        <div className="flex h-full w-60 flex-col">
          <SidebarContent client={client} />
        </div>
      </aside>
      <Sheet open={phone && openOnPhone} onOpenChange={setOpenOnPhone}>
        <SheetContent
          side="left"
          aria-describedby={undefined}
          closeButton={false}
          className="flex w-72 max-w-[85vw] flex-col gap-0 border-sidebar-border bg-sidebar p-0"
        >
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarToggle shown className="absolute left-3 top-[1.125rem]" onToggle={closeOnPhone} />
          <SidebarContent client={client} onPick={closeOnPhone} />
        </SheetContent>
      </Sheet>
      {!(phone && openOnPhone) && (
        <SidebarToggle
          shown={phone ? openOnPhone : shown}
          onToggle={toggle}
          className="absolute left-3 top-[1.125rem] z-50 md:fixed"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            "relative z-40 flex min-h-[4.5rem] md:sticky md:top-0 w-full shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-b bg-background/95 px-4 py-3.5 backdrop-blur md:px-8",
            !wide && "pl-14 md:pl-16",
          )}
        >
          <Switcher current={client} />
          <div className="w-full sm:ml-auto sm:w-auto">
            <ScopeBar />
          </div>
        </header>
        <main className="w-full max-w-[84rem] flex-1 px-4 pb-28 pt-8 md:px-8 md:pt-10">{children}</main>
      </div>
    </div>
  );
}
