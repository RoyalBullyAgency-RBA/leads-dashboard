// The signed-in view: client sidebar, then the Messages of the chosen campaign. Until data comes
// in, it says how data gets in: CallSling, set up on the connection page (#14, Stefan 2026-10-17).
import { Link, createFileRoute } from "@tanstack/react-router";
import { History, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_authed/dashboard")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { session } = Route.useRouteContext();

  return (
    <AppShell
      session={session}
      page="messages"
      title="All messages"
      subtitle="No calls or texts yet"
      sidebar={
        <>
          <p className="px-5 pb-1 pt-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Clients
          </p>
          <p className="px-5 text-sm text-zinc-400">None yet</p>
        </>
      }
    >
      <EmptyState />
    </AppShell>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">Nothing here yet</h2>
      <p className="mt-1 text-sm text-zinc-500">Calls and texts come in from CallSling:</p>
      <ul className="mt-6 space-y-5">
        <WayIn
          icon={<Radio className="size-4" />}
          title="New calls and texts"
          body="CallSling sends each new call and text here as it happens, once the dashboard's webhook address and signature key are set up."
        />
        <WayIn
          icon={<History className="size-4" />}
          title="Past calls"
          body="Fetched with CallSling's API key. CallSling currently refuses our server's address, so this waits on CallSling approving it."
        />
      </ul>
      <Link
        to="/callsling"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        Check CallSling health
      </Link>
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
