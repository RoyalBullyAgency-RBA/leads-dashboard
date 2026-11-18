// The agency view's Clients list (#28), where signing in lands: every Client, Royal Bully
// included, with what is connected to it and how many Messages it has. Clients are added here
// by name, and renamed here or on their config page (#29). An inactive Client is marked so (#109).
import { Link, createFileRoute } from "@tanstack/react-router";
import { Pencil, Settings } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { InactiveBadge } from "@/components/business-details";
import { ClientFlag } from "@/components/client-flag";
import { ClientNameForm } from "@/components/client-name-form";
import { FieldProblem } from "@/components/field-problem";
import { LoadError } from "@/components/message-list";
import { useAddClient } from "@/hooks/use-client-writes";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";
import { clientNameProblem, type CallSlingCompany, type Client } from "@/lib/clients";
import { cn } from "@/lib/utils";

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
        <AddClientForm clients={clients.data} />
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
                  clients={clients.data}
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
  clients,
  companies,
  messageCount,
}: {
  client: Client;
  clients: Client[];
  companies: CallSlingCompany[];
  messageCount: number | null;
}) {
  const [renaming, setRenaming] = useState(false);
  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        {renaming ? (
          <ClientNameForm
            client={client}
            clients={clients}
            onDone={() => setRenaming(false)}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/clients/$clientId"
                  params={{ clientId: client.id }}
                  className={cn(
                    "font-medium hover:underline",
                    client.active ? "text-zinc-900" : "text-zinc-500",
                  )}
                >
                  {client.name}
                </Link>
                {!client.active && <InactiveBadge />}
              </div>
              {client.flag && <ClientFlag flag={client.flag} />}
            </div>
            <button
              type="button"
              onClick={() => setRenaming(true)}
              aria-label={`Rename ${client.name}`}
              title="Rename"
              className={rowActionClass}
            >
              <Pencil className="size-4" />
            </button>
            <Link
              to="/clients/$clientId/config"
              params={{ clientId: client.id }}
              aria-label={`Config of ${client.name}`}
              title="Config"
              className={rowActionClass}
            >
              <Settings className="size-4" />
            </Link>
          </div>
        )}
      </td>
      <td className="px-4 py-3">
        {companies.length === 0 ? (
          <span className="text-zinc-400">None connected</span>
        ) : (
          <span className="flex flex-wrap gap-1.5">
            {companies.map((company) => (
              <span
                key={company.company_id}
                className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-900 ring-1 ring-emerald-100"
              >
                CallSling · {company.campaign_name ?? company.company_name}
              </span>
            ))}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums text-zinc-600">{messageCount ?? "…"}</td>
    </tr>
  );
}

const rowActionClass =
  "shrink-0 rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700";

// A Client needs only a name to exist; its CallSling company is linked on the CallSling page and
// the rest of its config is on its config page.
function AddClientForm({ clients }: { clients: Client[] }) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = useAddClient();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const refused = clientNameProblem(name, clients);
    setProblem(refused);
    if (refused) return;
    try {
      await add.mutateAsync(name);
      setName("");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="rounded-xl border border-zinc-200 bg-white p-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          aria-label="New Client's name"
          placeholder="New Client's name"
          value={name}
          // The field is emptied once the Client is added, so nothing is typed in meanwhile.
          disabled={add.isPending}
          onChange={(event) => {
            setName(event.target.value);
            setProblem(null);
          }}
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-400 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={add.isPending}
          className="shrink-0 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
        >
          {add.isPending ? "Adding…" : "Add Client"}
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}
