// The signed-in frame: sidebar with the pages and the account, header with the Client switcher,
// scrolling content. Layout is the accepted prototype (round 3 of variant A), with the switcher
// and the agency view from #26's prototype: the agency view is for setup, a Client's view for
// analysis.
import { Link, useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { ClientSwitcher } from "@/components/client-switcher";
import { useClientHasJobs, useClients, useHealth, useRouting } from "@/hooks/use-routing";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/auth";
import { failingRows } from "@/lib/health";
import { cn } from "@/lib/utils";

// Which side of the switcher a page is on, and for a Client which of its pages: its Leads, or its
// Jobs (#228).
export type ShellView =
  | { kind: "agency"; page: AgencyPage }
  | { kind: "client"; clientId: string; page?: "leads" | "jobs" };

type AgencyPage = "clients" | "global" | "callsling" | "health" | "unassigned";

// The agency view's pages, in the sidebar's order. A new page is a new entry here.
const AGENCY_PAGES: {
  page: AgencyPage;
  to: "/clients" | "/global" | "/callsling" | "/health" | "/unassigned";
  label: string;
}[] = [
  { page: "clients", to: "/clients", label: "Clients" },
  { page: "global", to: "/global", label: "Global" },
  { page: "callsling", to: "/callsling", label: "CallSling" },
  { page: "health", to: "/health", label: "Health" },
  { page: "unassigned", to: "/unassigned", label: "Unassigned" },
];

// The count beside a page's link; `alert` highlights it when something needs doing, and `failing`
// marks it red when something is broken.
type NavCount = { count: number; alert?: boolean; failing?: boolean };

function useAgencyCounts(): Partial<Record<AgencyPage, NavCount>> {
  const { data: clients } = useClients();
  const { routing } = useRouting();
  const counts: Partial<Record<AgencyPage, NavCount>> = {};
  if (clients) counts.clients = { count: clients.length };
  // Unassigned's count is highlighted while anything waits there, so it gets noticed (#27,
  // story 21).
  if (routing) {
    const waiting = routing.unassigned.messages.length + routing.unassigned.unread.length;
    counts.unassigned = { count: waiting, alert: waiting > 0 };
  }
  // Health carries a red mark only while a row has failed (#97): amber, information and "not
  // reached" leave the menu as it is, so the mark always means "something needs you".
  const failing = useFailingCount();
  if (failing > 0) counts.health = { count: failing, failing: true };
  return counts;
}

// How many Health rows' latest result failed; 0 until Health has loaded.
function useFailingCount(): number {
  const { data } = useHealth();
  return data ? failingRows(data).length : 0;
}

export function AppShell({
  session,
  view,
  title,
  subtitle,
  children,
}: {
  session: Session;
  view: ShellView;
  title: ReactNode;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const name = displayName(session);

  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    await navigate({ to: "/" });
  }

  return (
    // Printed, a page is its title and content alone (#228: the Jobs page prints as the report).
    <div className="flex h-screen bg-zinc-50 text-zinc-900 print:block print:h-auto print:bg-white">
      <nav className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex print:hidden">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <BrandMark />
          <span className="font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3">
          <ViewLinks view={view} />
        </div>
        <div className="flex items-center gap-3 border-t border-zinc-200 p-4">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
            {name.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-zinc-500">{session.user.email}</p>
          </div>
          <SignOutButton onClick={signOut} />
        </div>
      </nav>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-zinc-200 bg-white px-4 py-4 md:px-8 print:border-0 print:px-0">
          <div className="flex items-center gap-3 print:hidden">
            <BrandMark className="shrink-0 md:hidden" />
            <div className="min-w-0 flex-1">
              <ClientSwitcher clientId={view.kind === "client" ? view.clientId : null} />
            </div>
            <SignOutButton onClick={signOut} className="md:hidden" />
          </div>
          <div className="mt-4 min-w-0 print:mt-0">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            <div className="text-sm text-zinc-500">{subtitle}</div>
          </div>
          {/* The sidebar is hidden on small screens, so its links sit under the title there. */}
          <div className="mt-4 flex gap-1 overflow-x-auto md:hidden print:hidden">
            <ViewLinks view={view} />
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-8 md:px-8 print:overflow-visible print:px-0 print:py-4">
          {children}
        </div>
      </section>
    </div>
  );
}

function ViewLinks({ view }: { view: ShellView }) {
  const counts = useAgencyCounts();
  const failing = useFailingCount();
  if (view.kind === "client") return <ClientLinks view={view} failing={failing} />;
  return (
    <>
      {AGENCY_PAGES.map(({ page, to, label }) => (
        <Link key={page} to={to} className={sideLinkClass(view.page === page)}>
          <SideLabel label={label} active={view.page === page} count={counts[page]} />
        </Link>
      ))}
    </>
  );
}

// A Client's pages: its Leads, and its Jobs once it has any (#228).
function ClientLinks({
  view,
  failing,
}: {
  view: Extract<ShellView, { kind: "client" }>;
  failing: number;
}) {
  const hasJobs = useClientHasJobs(view.clientId);
  const onJobs = view.page === "jobs";
  return (
    <>
      <Link
        to="/clients/$clientId"
        params={{ clientId: view.clientId }}
        className={sideLinkClass(!onJobs)}
      >
        <SideLabel label="Messages" active={!onJobs} />
      </Link>
      {(onJobs || hasJobs.data) && (
        <Link
          to="/clients/$clientId/jobs"
          params={{ clientId: view.clientId }}
          className={sideLinkClass(onJobs)}
        >
          <SideLabel label="Jobs" active={onJobs} />
        </Link>
      )}
      {/* A Client's view stays about the Client: Health shows here only while something has
            failed, so it's seen in the view used most (#97). */}
      {failing > 0 && (
        <Link
          to="/health"
          className="flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50 md:mb-0.5"
        >
          <SideLabel label="Health" active={false} count={{ count: failing, failing: true }} />
        </Link>
      )}
    </>
  );
}

function sideLinkClass(active: boolean): string {
  return cn(
    "flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium md:mb-0.5",
    active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100",
  );
}

function SideLabel({
  label,
  active,
  count,
}: {
  label: string;
  active: boolean;
  count?: NavCount | undefined;
}) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count && (
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs tabular-nums",
            // A highlight stays on the open page too, so it isn't mistaken for dealt with.
            count.failing
              ? "bg-red-600 font-semibold text-white"
              : count.alert
                ? "bg-amber-100 font-semibold text-amber-900"
                : active
                  ? "bg-white/15"
                  : "bg-zinc-100 text-zinc-500",
          )}
        >
          {count.count}
          {count.failing && <span className="sr-only"> failing</span>}
        </span>
      )}
    </>
  );
}

function SignOutButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700",
        className,
      )}
      aria-label="Sign out"
      title="Sign out"
    >
      <LogOut className="size-4" />
    </button>
  );
}
