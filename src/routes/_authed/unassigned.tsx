// Unassigned (#31), in the agency view: Messages from CallSling companies no Client is linked to,
// and the deliveries the app couldn't read, with the same table and details as a Client's view.
// Nothing is dropped while it waits, and linking its company on the CallSling page is the whole
// fix: its Messages move to that Client at once (#27, stories 19 to 22).
import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadError, MessageList } from "@/components/message-list";
import { useRouting } from "@/hooks/use-routing";

export const Route = createFileRoute("/_authed/unassigned")({
  head: () => ({ meta: [{ title: "Unassigned · Leads Dashboard" }] }),
  component: UnassignedPage,
});

function UnassignedPage() {
  const { session } = Route.useRouteContext();
  const { routing, error } = useRouting();
  const unassigned = routing?.unassigned;
  const waiting = unassigned ? unassigned.messages.length + unassigned.unread.length : 0;

  let body: ReactNode;
  if (!unassigned && error) body = <LoadError message={error} />;
  else if (!unassigned) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else
    body = (
      <div className="space-y-4">
        {error && <LoadError message={error} stale />}
        {waiting === 0 ? (
          <NothingWaiting />
        ) : (
          <MessageList messages={unassigned.messages} unread={unassigned.unread} />
        )}
      </div>
    );

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "unassigned" }}
      title="Unassigned"
      subtitle={
        waiting > 0
          ? `${waiting} waiting, newest first. Linking a company to a Client on the CallSling page moves its Messages there.`
          : "Messages no Client is linked to yet, and deliveries the app couldn't read."
      }
    >
      {body}
    </AppShell>
  );
}

function NothingWaiting() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-dashed border-zinc-300 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">Nothing is waiting to be assigned.</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Every CallSling company that has sent a call is linked to a Client, and every delivery was
        read.
      </p>
      <Link
        to="/clients"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        See every Client
      </Link>
    </div>
  );
}
