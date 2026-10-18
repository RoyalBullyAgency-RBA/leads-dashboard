// A Client's config page (#29), in the agency view: its first config fields from #7. The name and
// the Facade email are changed here. Its CallSling company is only shown, since links are changed
// on the CallSling page alone, so each link has one place (#27, story 13).
import { Link, createFileRoute } from "@tanstack/react-router";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ClientFlag } from "@/components/client-flag";
import { ClientNameForm } from "@/components/client-name-form";
import { FieldProblem } from "@/components/field-problem";
import { LoadError } from "@/components/message-list";
import { useSetFacadeEmail } from "@/hooks/use-client-writes";
import { errorMessage, useCallSlingCompanies, useClients } from "@/hooks/use-routing";
import { facadeEmailProblem, type CallSlingCompany, type Client } from "@/lib/clients";

export const Route = createFileRoute("/_authed/clients/$clientId/config")({
  head: () => ({ meta: [{ title: "Client config · Leads Dashboard" }] }),
  component: ConfigPage,
});

function ConfigPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const client = clients.data?.find((c) => c.id === clientId);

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
        <FacadeEmailField client={client} />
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

function Field({
  label,
  hint,
  labelFor,
  children,
}: {
  label: string;
  hint: string;
  labelFor?: string;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-zinc-200 bg-white p-5">
      {labelFor ? (
        <label id={heading} htmlFor={labelFor} className="block text-sm font-medium">
          {label}
        </label>
      ) : (
        <h2 id={heading} className="text-sm font-medium">
          {label}
        </h2>
      )}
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
          <li key={company.campaign_id} className="px-4 py-2.5 text-sm">
            <p className="font-medium">{company.company_name}</p>
            <p className="text-zinc-500">
              Campaign: {company.campaign_name}{" "}
              <span className="tabular-nums text-zinc-400">({company.campaign_id})</span>
            </p>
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

// Only stored for now: the Facade email Channel itself comes later (#27, out of scope).
function FacadeEmailField({ client }: { client: Client }) {
  const [email, setEmail] = useState(client.facade_email ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useSetFacadeEmail();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const refused = facadeEmailProblem(email);
    setProblem(refused);
    if (refused) return;
    try {
      await save.mutateAsync({ id: client.id, email });
      setEmail(email.trim());
      setSaved(true);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <Field
      label="Facade email"
      labelFor="facade-email"
      hint="The address Royal Bully gives out for this Client. Leave it empty if there's none yet."
    >
      <form onSubmit={(event) => void submit(event)}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="facade-email"
            type="text"
            inputMode="email"
            autoComplete="off"
            value={email}
            // The saved address replaces the field's text, so nothing is typed in meanwhile.
            disabled={save.isPending}
            onChange={(event) => {
              setEmail(event.target.value);
              setProblem(null);
              setSaved(false);
            }}
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label="Save Facade email"
            disabled={save.isPending}
            className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
          >
            {save.isPending ? "Saving…" : "Save"}
          </button>
        </div>
        {problem && <FieldProblem message={problem} />}
        {saved && <p className="mt-2 text-sm text-emerald-700">Saved.</p>}
      </form>
    </Field>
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
