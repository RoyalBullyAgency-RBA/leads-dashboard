// A Client's view (#28), for analysis: only that Client's Messages, newest first, with the details
// alongside as before (#23). Which Messages are its comes from the CallSling links (#27,
// "Routing"); Messages no link claims wait in Unassigned instead. They can be filtered by Source,
// kept in the address, and a Channels panel shows what feeds the Client (#32; layout from #26's
// prototype).
import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { LoadError, MessageList } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import { errorMessage, useCallSlingCompanies, useClients, useRouting } from "@/hooks/use-routing";
import type { CallSlingCompany } from "@/lib/clients";
import type { Routing, Source } from "@/lib/routing";
import { cn } from "@/lib/utils";
import type { Message } from "@/lib/messages";
import { IMPORT_FILE, isImported } from "@/prototype/callsling-import/fake-imports";
import { VariantB } from "@/prototype/client-view/variant-b-overview";
import { VariantC } from "@/prototype/client-view/variant-c-leads";
import { VariantE } from "@/prototype/client-view/variant-e-funnel";
import { VariantF } from "@/prototype/client-view/variant-f-contacts";
import { currentVariant as clientViewVariant } from "@/prototype/client-view/variant";

type ClientSearch = { source?: string };

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  // A Source is its label, or the phone number of a number with none, so it reads in the address.
  validateSearch: (search: Record<string, unknown>): ClientSearch => {
    const source = search["source"];
    if (typeof source === "string" && source) return { source };
    // The router reads a label that looks like a number as one.
    if (typeof source === "number") return { source: String(source) };
    return {};
  },
  component: ClientView,
});

function ClientView() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  const linked = (companies.data ?? []).filter((c) => c.client_id === clientId);
  const sources = routing?.sourcesFor(clientId) ?? [];
  // A Source the Client doesn't have (relabelled since the link was made, say) shows everything.
  const source = sources.some((s) => s.name === search.source) ? search.source : undefined;
  const all = routing?.messagesFor(clientId) ?? [];
  const messages = routing?.messagesFor(clientId, source) ?? [];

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
        {all.length === 0 ? (
          <div className="flex flex-col items-start gap-6 lg:flex-row">
            <div className="w-full min-w-0 flex-1">
              <NoMessages connected={linked.length > 0} />
            </div>
            <div className="w-full lg:w-72 lg:shrink-0">
              <Channels linked={linked} routing={routing} />
            </div>
          </div>
        ) : (
          // PROTOTYPE (client-view, #39): each variant decides what the view opens on.
          <ClientViewVariant clientId={clientId} messages={all} sourceOf={routing.sourceOf} />
        )}
      </div>
    );

  const calls = `${all.length} ${all.length === 1 ? "call" : "calls"}`;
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

// All first, then each Source, the most calls first (#27, stories 25 to 27). Each chip puts its
// Source in the address, so a view can be linked to and the back button undoes a choice. They're
// toggle buttons rather than links: the router marks a link "current" by its own rules, which
// don't know that a Source the Client lacks means All.
function SourceChips({
  total,
  sources,
  active,
}: {
  total: number;
  sources: Source[];
  active: string | undefined;
}) {
  const navigate = Route.useNavigate();
  const chip = (name: string | undefined, label: string, count: number, labelled = true) => (
    <button
      key={name ?? ""}
      type="button"
      aria-pressed={active === name}
      title={labelled ? undefined : "This number has no Source label yet"}
      onClick={() => void navigate({ search: name === undefined ? {} : { source: name } })}
      className={cn(
        "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition",
        active === name
          ? "border-zinc-900 bg-zinc-900 text-white"
          : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50",
        !labelled && "tabular-nums",
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
  return (
    <div role="group" aria-label="Sources" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-zinc-500">Source</span>
      {chip(undefined, "All", total)}
      {sources.map((source) => chip(source.name, source.name, source.count, source.labelled))}
    </div>
  );
}

// What feeds the Client, read-only (#27, story 29): each linked CallSling company with its
// campaign and the numbers seen in its calls, with their Sources. Links change on the CallSling
// page only.
function Channels({ linked, routing }: { linked: CallSlingCompany[]; routing: Routing }) {
  return (
    <section
      aria-labelledby="client-channels"
      className="rounded-xl border border-zinc-200 bg-white p-5"
    >
      <h2 id="client-channels" className="font-semibold tracking-tight">
        Channels
      </h2>
      <p className="mt-0.5 text-sm text-zinc-500">What feeds this Client.</p>
      {linked.length === 0 ? (
        <p className="mt-4 rounded-lg bg-zinc-50 px-3 py-4 text-sm text-zinc-600">
          No Channels connected.
        </p>
      ) : (
        <div className="mt-4 rounded-lg border border-zinc-200 p-3">
          <p className="text-sm font-semibold">CallSling</p>
          {linked.map((company) => {
            const numbers = routing.numbers.filter((n) => n.campaignId === company.campaign_id);
            return (
              <div key={company.campaign_id} className="mt-3 border-t border-zinc-100 pt-3">
                <p className="text-sm font-medium">{company.company_name}</p>
                <p className="text-xs text-zinc-500">Campaign {company.campaign_name}</p>
                {numbers.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-400">No numbers seen yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {numbers.map((number) => (
                      <li
                        key={number.trackingNumberId}
                        className="flex flex-wrap justify-between gap-x-3"
                      >
                        <span className="tabular-nums">{number.phoneNumber}</span>
                        <span className={number.source ? "text-zinc-700" : "text-zinc-400"}>
                          {number.source ?? "No Source yet"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Link
        to="/callsling"
        className="mt-3 inline-flex min-h-9 items-center text-sm font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900"
      >
        {linked.length === 0 ? "Connect one on the CallSling page" : "Change on the CallSling page"}
      </Link>
    </section>
  );
}

function ClientViewVariant(props: {
  clientId: string;
  messages: Message[];
  sourceOf: (m: Message) => string;
}) {
  const variant = clientViewVariant();
  if (variant === "B") return <VariantB {...props} />;
  if (variant === "E") return <VariantE {...props} />;
  if (variant === "F") return <VariantF {...props} />;
  return <VariantC {...props} band />;
}

function ImportBanner({ messages }: { messages: Message[] }) {
  const imported = messages.filter((m) => isImported(m.deliveryId)).length;
  if (imported === 0) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span className="font-semibold tabular-nums">{imported}</span> of these{" "}
      <span className="tabular-nums">{messages.length}</span> calls are imported from CallSling's
      export ({IMPORT_FILE}), marked <span className="font-medium">Imported</span>; the rest came in
      live. Imported calls are replaced by the API's own copies once it works.
    </div>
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
