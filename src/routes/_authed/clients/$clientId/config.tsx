// A Client's config page (#29), in the agency view. Only the name is changed here. Its CallSling
// company is only shown, since links are changed on the CallSling page alone, so each link has one
// place (#27, story 13). Its contacts are only shown too (#53): they are a dated copy of the
// Client Contacts page, which stays the record until editing exists in the app (#52). So is what
// it gets from Global (#56), which is changed only where the Global page says. Its Facade phones
// are the CallSling numbers routing has seen for its companies (#55), so they mirror CallSling.
import { Link, createFileRoute } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { ClientNameForm } from "@/components/client-name-form";
import { GlobalSettingsList } from "@/components/global-settings";
import { LoadError } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import {
  errorMessage,
  useCallSlingCompanies,
  useClientContacts,
  useClients,
  useGlobalSettings,
  useRouting,
} from "@/hooks/use-routing";
import type { CallSlingCompany } from "@/lib/clients";
import {
  CHANGE_AT,
  clientContacts,
  copiedFrom,
  type ClientContactView,
  type ContactField,
  type GlobalSettings,
} from "@/lib/contacts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/clients/$clientId/config")({
  head: () => ({ meta: [{ title: "Client config · Leads Dashboard" }] }),
  component: ConfigPage,
});

function ConfigPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const contacts = useClientContacts();
  const global = useGlobalSettings();
  const { routing, error: routingError } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  // The contacts, the Facade phones and what the Client gets from Global are one view, shown once
  // all have loaded. A failed refresh of the deliveries keeps the numbers already seen.
  const view =
    client && contacts.data && global.data !== undefined && companies.data && routing
      ? clientContacts({
          rows: contacts.data,
          clientId: client.id,
          global: global.data,
          callsling: { companies: companies.data, numbers: routing.numbers },
        })
      : null;
  const viewError = contacts.error ?? global.error ?? (routing ? null : routingError);

  let body: ReactNode;
  if (clients.error) body = <LoadError message={errorMessage(clients.error)} />;
  else if (!clients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else if (!client) body = <NotAClient />;
  else
    body = (
      <div key={client.id} className="mx-auto max-w-2xl space-y-6">
        <Field label="Name" hint="Royal Bully's name for the Client, not CallSling's.">
          <ClientNameForm client={client} clients={clients.data} />
        </Field>
        <CallSlingField
          companies={companies.data?.filter((c) => c.client_id === client.id) ?? null}
          error={companies.error ? errorMessage(companies.error) : null}
        />
        <ContactsField view={view} error={viewError && errorMessage(viewError)} />
        <FromGlobalField
          settings={view?.fromGlobal ?? null}
          error={viewError && errorMessage(viewError)}
        />
      </div>
    );

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "clients" }}
      title={client?.name ?? "Client"}
      subtitle={
        <>
          Config.{" "}
          {client && (
            <Link
              to="/clients/$clientId"
              params={{ clientId: client.id }}
              className="font-medium text-zinc-700 underline-offset-2 hover:underline"
            >
              See its Messages
            </Link>
          )}
          {client?.flag && <ClientFlag flag={client.flag} />}
        </>
      }
    >
      {body}
    </AppShell>
  );
}

function Field({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-zinc-200 bg-white p-5">
      <h2 id={heading} className="text-sm font-medium">
        {label}
      </h2>
      <p className="mt-0.5 text-sm text-zinc-500">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function CallSlingField({
  companies,
  error,
}: {
  companies: CallSlingCompany[] | null;
  error: string | null;
}) {
  let shown: ReactNode;
  if (error) shown = <LoadError message={error} />;
  else if (!companies) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else if (companies.length === 0) shown = <p className="text-sm text-zinc-700">No CallSling</p>;
  else
    shown = (
      <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
        {companies.map((company) => (
          <li key={company.company_id} className="px-4 py-2.5 text-sm">
            <p className="font-medium">
              {company.company_name}{" "}
              <span className="font-normal tabular-nums text-zinc-400">
                (Company {company.company_id})
              </span>
            </p>
            {company.campaign_id && (
              <p className="text-zinc-500">
                Campaign: {company.campaign_name}{" "}
                <span className="tabular-nums text-zinc-400">({company.campaign_id})</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    );
  return (
    <Field label="CallSling" hint="The CallSling company whose calls are this Client's.">
      {shown}
      <Link
        to="/callsling"
        className="mt-3 inline-flex text-sm font-medium text-zinc-700 underline-offset-2 hover:underline"
      >
        Change it on the CallSling page
      </Link>
    </Field>
  );
}

// Read-only (#52, story 16): nothing here changes a contact, and the database refuses the
// browser's writes to them anyway.
function ContactsField({ view, error }: { view: ClientContactView | null; error: string | null }) {
  const hint = view ? copiedFrom(view.asOf) : "Copied from Client Contacts.";

  let shown: ReactNode;
  if (error) shown = <LoadError message={error} />;
  else if (!view) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else
    shown = (
      <>
        <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {view.fields.map((field) => (
            <ContactLine key={field.kind} field={field} />
          ))}
        </div>
        <p className="mt-3 text-sm text-zinc-500">
          Client Contacts is the record until editing comes to the app. Change a value on{" "}
          <a
            href={CHANGE_AT["Client Contacts"]}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-zinc-700 underline underline-offset-2"
          >
            the Client Contacts page
          </a>
          .
        </p>
      </>
    );
  return (
    <Field label="Contacts" hint={hint}>
      {shown}
    </Field>
  );
}

// What every Client gets, shown here so its settings are in one place (#52, story 5). It is
// changed for every Client at once, so this links to the Global page rather than saying how.
function FromGlobalField({
  settings,
  error,
}: {
  settings: GlobalSettings | null;
  error: string | null;
}) {
  const hint = settings
    ? `What every Client gets. ${copiedFrom(settings.asOf)}`
    : "What every Client gets.";

  let shown: ReactNode;
  if (error) shown = <LoadError message={error} />;
  else if (!settings) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else shown = <GlobalSettingsList settings={settings} />;
  return (
    <Field label="From Global" hint={hint}>
      {shown}
      <Link
        to="/global"
        className="mt-3 inline-flex text-sm font-medium text-zinc-700 underline-offset-2 hover:underline"
      >
        See the Global page
      </Link>
    </Field>
  );
}

function ContactLine({ field }: { field: ContactField }) {
  const heading = useId();
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"
    >
      <div className="flex items-center gap-2">
        <h3 id={heading} className="text-sm font-medium">
          {field.label}
        </h3>
        <Ownership ownership={field.ownership} />
      </div>
      <div className="min-w-0">
        {field.contacts.length === 0 ? (
          <p className="text-sm italic text-zinc-500">
            {field.empty === "no callsling" ? "No CallSling" : "None yet"}
          </p>
        ) : (
          <ContactList field={field} />
        )}
        {/* Why a Facade phone might be missing (#52, story 19). */}
        {field.kind === "facade_phone" && field.empty !== "no callsling" && (
          <p className="mt-1.5 text-xs text-zinc-500">
            A number appears once a call to it has reached the app.
          </p>
        )}
      </div>
      <span className="w-fit self-start rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
        {field.origin}
      </span>
    </div>
  );
}

function ContactList({ field }: { field: ContactField }) {
  return (
    <ul className="space-y-1.5">
      {field.contacts.map((contact) => (
        <li key={contact.value} className="text-sm">
          <span className="font-mono wrap-break-word">{contact.value}</span>
          {contact.unconfirmed && (
            <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900 ring-1 ring-amber-100">
              unconfirmed
            </span>
          )}
          {/* Only a Facade email forwards; one that forwards nowhere says so. */}
          {field.kind === "facade_email" && (
            <p className="mt-0.5 text-xs wrap-break-word text-zinc-500">
              Forwards to {contact.forwardsTo.join(", ") || "none yet"}
            </p>
          )}
          {contact.company && (
            <p className="mt-0.5 text-xs wrap-break-word text-zinc-500">
              {contact.company.name}{" "}
              <span className="tabular-nums text-zinc-400">(Company {contact.company.id})</span>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

// "ours" is Royal Bully's (a Facade); "theirs" is the Client's own.
function Ownership({ ownership }: { ownership: ContactField["ownership"] }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        ownership === "ours"
          ? "bg-zinc-900 text-white"
          : "text-zinc-700 ring-1 ring-zinc-300 ring-inset",
      )}
    >
      {ownership}
    </span>
  );
}
