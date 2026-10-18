// The signed-in frame: sidebar with the pages and the account, header, scrolling content.
// Layout is the accepted prototype (round 3 of variant A).
import { Link, useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Page = "messages" | "callsling";

export function AppShell({
  session,
  page,
  title,
  subtitle,
  sidebar,
  pageNarrowed = false,
  children,
}: {
  session: Session;
  page: Page;
  // True when the page shows a part of itself (one client), so its link isn't highlighted.
  pageNarrowed?: boolean;
  title: string;
  subtitle: string;
  sidebar?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const name = displayName(session);

  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    await navigate({ to: "/" });
  }

  return (
    <div className="flex h-screen bg-zinc-50 text-zinc-900">
      <nav className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <BrandMark />
          <span className="font-semibold tracking-tight">Leads Dashboard</span>
        </div>
        <div className="space-y-0.5 px-3">
          <SideLink
            to="/dashboard"
            active={page === "messages" && !pageNarrowed}
            label="All messages"
          />
          <SideLink to="/callsling" active={page === "callsling"} label="CallSling health" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{sidebar}</div>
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
        <header className="border-b border-zinc-200 bg-white px-4 py-5 md:px-8">
          <div className="flex items-center gap-4">
            <BrandMark className="md:hidden" />
            <div className="mr-auto min-w-0">
              <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
              <p className="text-sm text-zinc-500">{subtitle}</p>
            </div>
            <SignOutButton onClick={signOut} className="md:hidden" />
          </div>
          <div className="mt-4 flex gap-1 md:hidden">
            <SideLink
              to="/dashboard"
              active={page === "messages" && !pageNarrowed}
              label="All messages"
            />
            <SideLink to="/callsling" active={page === "callsling"} label="CallSling" />
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-8 md:px-8">{children}</div>
      </section>
    </div>
  );
}

function SideLink({
  to,
  active,
  label,
}: {
  to: "/dashboard" | "/callsling";
  active: boolean;
  label: string;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "flex items-center rounded-lg px-2.5 py-2 text-sm font-medium",
        active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100",
      )}
    >
      {label}
    </Link>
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
