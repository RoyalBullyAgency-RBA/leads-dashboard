// The agency view's Clients list (#28), where signing in lands: every Client, Royal Bully
// included, with what is connected to it and how many Messages it has. Read-only for now;
// adding and renaming come with the config page (#29).
import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { LoadError } from "@/components/message-list";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";
import type { CallSlingCompany, Client } from "@/lib/clients";

export const Route = createFileRoute("/_authed/clients/")({
  head: () => ({ meta: [{ title: "Clients · Leads Dashboard" }] }),
  component: ClientsPage,
});

function ClientsPage() {
  const { session } = Route.useRouteContext();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error: messagesError } = useRouting();

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else
    body = (
      <div className="space-y-4">
        {messagesError && <LoadError message={messagesError} stale={!!routing} />}
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Channels connected</th>
                <th className="px-4 py-3 text-right font-medium">Messages</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {clients.data.map((client) => (
                <ClientRow
                  key={client.id}
                  client={client}
                  companies={(companies.data ?? []).filter((c) => c.client_id === client.id)}
                  messageCount={routing?.messagesFor(client.id).length ?? null}
                />
              ))}
            </tbody>
          </table>
          {clients.data.length === 0 && (
            <p className="p-10 text-center text-sm text-zinc-500">No Clients yet.</p>
          )}
        </div>
      </div>
    );

  const count = clients.data?.length;
  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "clients" }}
      title="Clients"
      subtitle={
        count === undefined
          ? "Every business we run leads for, Royal Bully included."
          : `${count} ${count === 1 ? "Client" : "Clients"}, Royal Bully included. Choose one to see its Messages.`
      }
    >
      {body}
    </AppShell>
  );
}

function ClientRow({
  client,
  companies,
  messageCount,
}: {
  client: Client;
  companies: CallSlingCompany[];
  messageCount: number | null;
}) {
  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <Link
          to="/clients/$clientId"
          params={{ clientId: client.id }}
          className="font-medium text-zinc-900 hover:underline"
        >
          {client.name}
        </Link>
        {client.flag && <ClientFlag flag={client.flag} />}
      </td>
      <td className="px-4 py-3">
        {companies.length === 0 ? (
          <span className="text-zinc-400">None connected</span>
        ) : (
          <span className="flex flex-wrap gap-1.5">
            {companies.map((company) => (
              <span
                key={company.campaign_id}
                className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-900 ring-1 ring-emerald-100"
              >
                CallSling · {company.campaign_name}
              </span>
            ))}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums text-zinc-600">{messageCount ?? "…"}</td>
    </tr>
  );
}
