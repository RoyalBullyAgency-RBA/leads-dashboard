import { Link, createFileRoute } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { BusinessDetails, InactiveBadge } from "@/components/business-details";
import { ClientDomains } from "@/components/client-domains";
import { ClientFlag } from "@/components/client-flag";
import { ClientNameForm } from "@/components/client-name-form";
import { ConfigHistory } from "@/components/config-history";
import { GlobalSettingsList } from "@/components/global-settings";
import { JobsCrmSettings } from "@/components/jobs-crm";
import { LoadError } from "@/components/message-list";
import { NotAClient } from "@/components/not-a-client";
import { OwnContacts } from "@/components/own-contacts";
import { ClientRecipients } from "@/components/recipients";
import { RingToNumber } from "@/components/ring-to";
import {
  errorMessage,
  useApiRows,
  useCallSlingCompanies,
  useCallSlingNumbers,
  useClientContacts,
  useClientDomains,
  useClients,
  useGlobalRecipientsOff,
  useGlobalSettings,
  useRecipients,
  useRingTos,
  useRouting,
} from "@/hooks/use-routing";
import type { CallSlingCompany, Client } from "@/lib/clients";
import {
  clientContacts,
  clientDomains,
  readFrom,
  type CallSlingPlace,
  type ClientContactView,
  type Contact,
  type ContactField,
  type DomainRow,
  type GlobalSettings,
} from "@/lib/contacts";
import { clientRecipients, type ClientRecipients as ClientRecipientsView } from "@/lib/recipients";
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
  const recipients = useRecipients();
  const recipientsOff = useGlobalRecipientsOff();
  const apiRows = useApiRows();
  const numbers = useCallSlingNumbers();
  const ringTos = useRingTos();
  const domains = useClientDomains();
  const { routing, error: routingError } = useRouting();
  const client = clients.data?.find((c) => c.id === clientId);
  const view =
    client &&
    contacts.data &&
    global.data !== undefined &&
    companies.data &&
    apiRows.data &&
    numbers.data &&
    ringTos.data &&
    routing
      ? clientContacts({
          rows: contacts.data,
          clientId: client.id,
          global: global.data,
          companies: companies.data,
          apiRows: apiRows.data,
          numbers: numbers.data,
          seenNumbers: routing.numbers,
          ringTos: ringTos.data,
        })
      : null;
  // A first read that fails replaces the view, so no Facade phone goes missing unsaid.
  const viewError =
    contacts.error ??
    global.error ??
    ringTos.error ??
    (apiRows.data ? null : apiRows.error) ??
    (numbers.data ? null : numbers.error) ??
    (routing ? null : routingError);
  const viewErrorText = viewError !== null && viewError !== "" ? errorMessage(viewError) : null;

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
        <Field
          label="Business details"
          hint="Who the Client is, and whether we still work for it. Each change is kept in History."
        >
          <BusinessDetails
            client={client}
            clientSites={
              <ClientSites
                clientId={client.id}
                domains={domains.data ?? null}
                error={domains.error ? errorMessage(domains.error) : null}
              />
            }
          />
        </Field>
        <CallSlingField
          companies={companies.data?.filter((c) => c.client_id === client.id) ?? null}
          error={companies.error ? errorMessage(companies.error) : null}
        />
        <ContactsField clientId={client.id} view={view} error={viewErrorText} />
        <RecipientsField
          clientId={client.id}
          view={
            recipients.data && recipientsOff.data
              ? clientRecipients(recipients.data, recipientsOff.data, client.id)
              : null
          }
          error={
            recipients.error || recipientsOff.error
              ? errorMessage(recipients.error ?? recipientsOff.error)
              : null
          }
        />
        <FromGlobalField settings={view?.fromGlobal ?? null} error={viewErrorText} />
        <DomainsField
          clientId={client.id}
          domains={domains.data ?? null}
          clients={clients.data}
          error={domains.error ? errorMessage(domains.error) : null}
        />
        <Field
          label="Jobs CRM"
          hint="Where the Client keeps its own work, how its Jobs reach us, and our access."
        >
          <JobsCrmSettings client={client} />
        </Field>
        <Field label="History" hint="Every change to this Client's config, newest first.">
          <ConfigHistory clientId={client.id} />
        </Field>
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
          {client && !client.active && (
            <span className="mt-1 flex items-center gap-2">
              <InactiveBadge />
              <span>We no longer work for this Client.</span>
            </span>
          )}
          {client?.flag !== undefined && client.flag !== null && client.flag !== "" && (
            <ClientFlag flag={client.flag} />
          )}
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
  if (error !== null && error !== "") shown = <LoadError message={error} />;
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
            {company.campaign_id !== null && company.campaign_id !== "" && (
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

function ContactsField({
  clientId,
  view,
  error,
}: {
  clientId: string;
  view: ClientContactView | null;
  error: string | null;
}) {
  const hint = view ? readFrom(view.asOf) : "Read from our servers.";

  let shown: ReactNode;
  if (error !== null && error !== "") shown = <LoadError message={error} />;
  else if (!view) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else
    shown = (
      <>
        <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {view.fields.map((field) => (
            <ContactLine key={field.kind} clientId={clientId} field={field} />
          ))}
        </div>
        <p className="mt-3 text-sm text-zinc-500">
          Own email and Own phone are edited here, and each change is kept in History. Facade emails
          and their forwards are as our servers had them that day, and are changed on the server
          until editing comes to the app. Facade phones mirror CallSling, active or inactive, so
          they are changed in CallSling; where each rings is typed here, as CallSling can't tell the
          app, and kept in History.
        </p>
      </>
    );
  return (
    <Field label="Contacts" hint={hint}>
      {shown}
    </Field>
  );
}

function RecipientsField({
  clientId,
  view,
  error,
}: {
  clientId: string;
  view: ClientRecipientsView | null;
  error: string | null;
}) {
  let shown: ReactNode;
  if (error !== null && error !== "") shown = <LoadError message={error} />;
  else if (!view) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else shown = <ClientRecipients clientId={clientId} view={view} />;
  return (
    <Field
      label="Recipients"
      hint="Who gets this Client's Messages. Nothing is sent by these settings yet."
    >
      {shown}
    </Field>
  );
}

function FromGlobalField({
  settings,
  error,
}: {
  settings: GlobalSettings | null;
  error: string | null;
}) {
  let shown: ReactNode;
  if (error !== null && error !== "") shown = <LoadError message={error} />;
  else if (!settings) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else shown = <GlobalSettingsList settings={settings} />;
  return (
    <Field label="From Global" hint="What every Client gets, set on the Global page.">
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

function ClientSites({
  clientId,
  domains,
  error,
}: {
  clientId: string;
  domains: DomainRow[] | null;
  error: string | null;
}) {
  let sites: ReactNode;
  if (error !== null && error !== "") sites = <LoadError message={error} />;
  else if (!domains) sites = <p className="text-sm text-zinc-400">Loading…</p>;
  else {
    const { clientSites } = clientDomains(domains, clientId);
    sites =
      clientSites.length === 0 ? (
        <p className="text-sm italic text-zinc-500">None yet</p>
      ) : (
        <ul className="space-y-1">
          {clientSites.map((site) => (
            <li key={site} className="font-mono text-sm wrap-break-word">
              {site}
            </li>
          ))}
        </ul>
      );
  }
  return (
    <>
      {sites}
      <p className="mt-0.5 text-xs text-zinc-500">
        Its domains with a Client-site role, changed under Domains.
      </p>
    </>
  );
}

function DomainsField({
  clientId,
  domains,
  clients,
  error,
}: {
  clientId: string;
  domains: DomainRow[] | null;
  clients: Client[];
  error: string | null;
}) {
  let shown: ReactNode;
  if (error !== null && error !== "") shown = <LoadError message={error} />;
  else if (!domains) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else shown = <ClientDomains clientId={clientId} rows={domains} clients={clients} />;
  return (
    <Field
      label="Domains"
      hint="Who owns each one, controls its DNS and hosts its mail: who to ask before changing it. Edited here, and each change is kept in History."
    >
      {shown}
    </Field>
  );
}

function ContactLine({ clientId, field }: { clientId: string; field: ContactField }) {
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
        {field.editable ? (
          <OwnContacts clientId={clientId} field={field} />
        ) : field.contacts.length === 0 ? (
          <p className="text-sm italic text-zinc-500">{field.empty}</p>
        ) : field.kind === "facade_phone" ? (
          <FacadePhones contacts={field.contacts} />
        ) : (
          <ul className="space-y-1.5">
            {field.contacts.map((contact) => (
              <li key={contact.value} className="text-sm">
                <span className="font-mono wrap-break-word">{contact.value}</span>
                {contact.unconfirmed && (
                  <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900 ring-1 ring-amber-100">
                    unconfirmed
                  </span>
                )}
                {field.kind === "facade_email" && (
                  <p className="mt-0.5 text-xs wrap-break-word text-zinc-500">
                    Forwards to {forwardsText(contact.forwardsTo)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {field.empty === "None yet" && <WhenNumbersAppear field={field} />}
      </div>
      {field.origin !== null && field.origin !== "" && (
        <span className="w-fit self-start rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
          {field.origin}
        </span>
      )}
    </div>
  );
}

function forwardsText(forwardsTo: string[]): string {
  const joined = forwardsTo.join(", ");
  return joined === "" ? "none yet" : joined;
}

function FacadePhones({ contacts }: { contacts: Contact[] }) {
  const groups: { place: CallSlingPlace | undefined; first: Contact; phones: Contact[] }[] = [];
  for (const contact of contacts) {
    const last = groups.at(-1);
    const place = contact.callsling;
    if (
      last &&
      last.place?.campaign?.id === place?.campaign?.id &&
      last.place?.company.id === place?.company.id
    )
      last.phones.push(contact);
    else groups.push({ place, first: contact, phones: [contact] });
  }
  return (
    <div className="space-y-2.5">
      {groups.map(({ place, first, phones }) => (
        <div key={first.callsling?.trackingNumberId ?? first.value}>
          <p className="text-xs text-zinc-500">
            Campaign {place?.campaign?.name ?? "not known yet"} · Company {place?.company.name}
          </p>
          <ul className="mt-1 space-y-1">
            {phones.map((contact) => (
              <li
                key={contact.callsling?.trackingNumberId ?? contact.value}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                <span className="font-mono">{contact.value}</span>
                {contact.callsling && <NumberStatus place={contact.callsling} />}
                {contact.callsling && contact.ringTo && (
                  <RingToNumber
                    phone={contact.value}
                    trackingNumberId={contact.callsling.trackingNumberId}
                    ringTo={contact.ringTo}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function NumberStatus({ place: { listed, status } }: { place: CallSlingPlace }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-xs",
        status === "active"
          ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100"
          : "bg-zinc-100 text-zinc-600",
      )}
    >
      {status ?? (listed ? "no status from CallSling" : "not in CallSling's list yet")}
    </span>
  );
}

function WhenNumbersAppear({ field }: { field: ContactField }) {
  if (field.kind !== "facade_phone") return null;
  return (
    <p className="mt-0.5 text-xs text-zinc-500">
      A number appears here once CallSling's daily list has it, or a call to it reaches the app.
    </p>
  );
}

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
