// The signed-in view: campaign sidebar, then the Messages of the chosen campaign. Layout is the
// accepted prototype (round 3 of variant A). Until data comes in, it says how data gets in.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileSpreadsheet, LogOut, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { supabase } from "@/integrations/supabase/client";
import { displayName } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/dashboard")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { session } = Route.useRouteContext();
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
        <div className="px-3">
          <SideItem active label="All messages" count={0} />
        </div>
        <p className="px-5 pb-1 pt-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Clients
        </p>
        <p className="flex-1 px-5 text-sm text-zinc-400">None yet</p>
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
        <header className="flex items-center gap-4 border-b border-zinc-200 bg-white px-4 py-5 md:px-8">
          <BrandMark className="md:hidden" />
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">All messages</h1>
            <p className="text-sm text-zinc-500">No calls or texts yet</p>
          </div>
          <SignOutButton onClick={signOut} className="md:hidden" />
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-10 md:px-8">
          <EmptyState />
        </div>
      </section>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">Nothing here yet</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Calls and texts appear here once CallSling's data is brought in. There are two ways in:
      </p>
      <ul className="mt-6 space-y-5">
        <WayIn
          icon={<FileSpreadsheet className="size-4" />}
          title="Past calls"
          body="Upload the export from CallSling's Call Reports page. Every call in it is added, and uploading the same calls again adds nothing twice."
        />
        <WayIn
          icon={<Radio className="size-4" />}
          title="New calls and texts"
          body="CallSling sends each new call and text here as it happens, once the dashboard's address is added in CallSling's webhook settings."
        />
      </ul>
      <p className="mt-6 text-xs text-zinc-400">Neither is connected yet.</p>
    </div>
  );
}

function WayIn({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
        {icon}
      </span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-zinc-500">{body}</p>
      </div>
    </li>
  );
}

function SideItem({ active, label, count }: { active: boolean; label: string; count: number }) {
  return (
    <div
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
        active ? "bg-zinc-900 text-white" : "text-zinc-700",
      )}
    >
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-xs tabular-nums",
          active ? "bg-white/15" : "bg-zinc-100 text-zinc-500",
        )}
      >
        {count}
      </span>
    </div>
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
