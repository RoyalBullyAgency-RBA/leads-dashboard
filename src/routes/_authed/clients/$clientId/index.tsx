// A Client's view (#28), for analysis: only that Client's Messages, newest first, with the details
// alongside as before (#23). Which Messages are its comes from the CallSling links (#27,
// "Routing"); Messages no link claims wait in Unassigned instead.
import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { LoadError, MessageList } from "@/components/message-list";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  component: ClientView,
});

function ClientView() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  const linked = (companies.data ?? []).filter((c) => c.client_id === clientId);
  const messages = routing?.messagesFor(clientId) ?? [];

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (!client) body = <NotAClient />;
  else if (!routing && error) body = <LoadError message={error} />;
  else if (!routing) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else
    body = (
      <div className="space-y-4">
        {error && <LoadError message={error} stale />}
        {messages.length === 0 ? (
          <NoMessages connected={linked.length > 0} />
        ) : (
          <MessageList key={clientId} messages={messages} />
        )}
      </div>
    );

  const calls = `${messages.length} ${messages.length === 1 ? "call" : "calls"}`;
  const campaigns = linked.map((c) => c.campaign_name).join(" + ");
  return (
    <AppShell
      session={session}
      view={{ kind: "client", clientId }}
      title={client?.name ?? "Client"}
      subtitle={
        <>
          {routing && client
            ? `${calls}, newest first${campaigns ? ` · CallSling: ${campaigns}` : ""}`
            : "Its Messages, newest first"}
          {client?.flag && <ClientFlag flag={client.flag} />}
        </>
      }
    >
      {body}
    </AppShell>
  );
}

function NoMessages({ connected }: { connected: boolean }) {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-dashed border-zinc-300 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">No Messages yet</h2>
      <p className="mt-1 text-sm text-zinc-500">
        {connected
          ? "Nothing has come in from its CallSling company yet."
          : "Nothing is connected to this Client yet. A CallSling company is linked to it on the CallSling page."}
      </p>
      <Link
        to="/callsling"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        Open CallSling
      </Link>
    </div>
  );
}

function NotAClient() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-8">
      <h2 className="text-lg font-semibold tracking-tight">No such Client</h2>
      <p className="mt-1 text-sm text-zinc-500">This address doesn't match a Client.</p>
      <Link
        to="/clients"
        className="mt-6 inline-flex rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800"
      >
        See every Client
      </Link>
    </div>
  );
}
