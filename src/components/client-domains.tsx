// A Client's domains, edited on its config page (#111): each one's role, who owns it, who controls
// its DNS and where its mail is hosted, so staff know who to ask before changing one, and catch-all
// on for a Facade domain. Each can be changed or removed, and another added. A name another Client
// has is refused naming that Client. The database logs each change in the Client's History.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useAddDomain, useChangeDomain, useRemoveDomain } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import {
  DOMAIN_PARTIES,
  DOMAIN_ROLES,
  EMPTY_DOMAIN,
  clientDomains,
  domainProblem,
  type DomainInput,
  type DomainParty,
  type DomainRole,
  type DomainRow,
  type DomainView,
} from "@/lib/contacts";

const INPUT =
  "min-w-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-normal text-zinc-900 outline-none focus:border-zinc-400 disabled:opacity-60";
const LABEL = "flex min-w-0 flex-col gap-1 text-xs font-medium text-zinc-600";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";

const PARTY_OPTIONS: [DomainParty | "", string][] = [
  ["", "Not known yet"],
  ["royal_bully", "Royal Bully"],
  ["client", "The Client"],
  ["other", "Another company"],
];

// `rows` is every Client's domains, which a new name is checked against.
export function ClientDomains({
  clientId,
  rows,
  clients,
}: {
  clientId: string;
  rows: DomainRow[];
  clients: Client[];
}) {
  const { domains } = clientDomains(rows, clientId);
  const add = useAddDomain();
  return (
    <div className="space-y-4">
      {domains.length === 0 ? (
        <p className="text-sm italic text-zinc-500">None yet</p>
      ) : (
        <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {domains.map((domain) => (
            <Domain
              key={domain.row.id}
              domain={domain}
              problemOf={(input) => domainProblem(input, rows, clients, clientId, domain.row.id)}
            />
          ))}
        </ul>
      )}
      <DomainForm
        label="Add a domain"
        initial={EMPTY_DOMAIN}
        submitLabel="Add domain"
        pending={add.isPending}
        problemOf={(input) => domainProblem(input, rows, clients, clientId)}
        save={(domain) => add.mutateAsync({ clientId, domain })}
        clearOnSave
      />
    </div>
  );
}

function Domain({
  domain,
  problemOf,
}: {
  domain: DomainView;
  problemOf: (input: DomainInput) => string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeDomain();
  const remove = useRemoveDomain();
  const { row } = domain;

  async function removeIt() {
    setProblem(null);
    try {
      await remove.mutateAsync(row.id);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <li role="group" aria-label={domain.name} className="px-4 py-3">
      {editing ? (
        <DomainForm
          label={`Change ${domain.name}`}
          initial={row}
          submitLabel="Save"
          pending={change.isPending}
          problemOf={problemOf}
          save={async (input) => {
            await change.mutateAsync({ id: row.id, domain: input });
            setEditing(false);
          }}
          cancel={() => setEditing(false)}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono font-medium wrap-break-word">{domain.name}</span>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700">
              {domain.role}
            </span>
            {domain.catchAll && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-900 ring-1 ring-emerald-100">
                catch-all {domain.catchAll}
              </span>
            )}
            <button
              type="button"
              aria-label={`Change ${domain.name}`}
              disabled={remove.isPending}
              onClick={() => setEditing(true)}
              className="text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40"
            >
              Change
            </button>
            <button
              type="button"
              aria-label={`Remove ${domain.name}`}
              disabled={remove.isPending}
              onClick={() => void removeIt()}
              className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
            >
              {remove.isPending ? "Removing…" : "Remove"}
            </button>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Owner: {domain.owner} · DNS: {domain.dnsControl} · Mail: {domain.mailHost}
          </p>
          {problem && <FieldProblem message={problem} />}
        </>
      )}
    </li>
  );
}

// Adding a domain, or changing one: its name, role and each "who", with the company named when it
// is another company's.
function DomainForm({
  label,
  initial,
  submitLabel,
  pending,
  problemOf,
  save,
  cancel,
  clearOnSave = false,
}: {
  label: string;
  initial: DomainInput;
  submitLabel: string;
  pending: boolean;
  problemOf: (input: DomainInput) => string | null;
  save: (input: DomainInput) => Promise<void>;
  cancel?: () => void;
  clearOnSave?: boolean;
}) {
  const [input, setInput] = useState<DomainInput>(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (more: Partial<DomainInput>) => {
    setInput((was) => ({ ...was, ...more }));
    setProblem(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const refused = problemOf(input);
    setProblem(refused);
    if (refused) return;
    try {
      await save(input);
      if (clearOnSave) setInput(EMPTY_DOMAIN);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form aria-label={label} onSubmit={(event) => void submit(event)} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LABEL}>
          Domain name
          <input
            placeholder="flyingcow.com"
            value={input.name}
            disabled={pending}
            onChange={(event) => set({ name: event.target.value })}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          Role
          <select
            value={input.role}
            disabled={pending}
            onChange={(event) => set({ role: event.target.value as DomainRole })}
            className={INPUT}
          >
            {Object.entries(DOMAIN_ROLES).map(([role, text]) => (
              <option key={role} value={role}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {DOMAIN_PARTIES.map(({ party, company, question, what }) => (
          <div key={party} className="flex min-w-0 flex-col gap-1.5">
            <label className={LABEL}>
              {question}
              <select
                value={input[party] ?? ""}
                disabled={pending}
                onChange={(event) => set({ [party]: (event.target.value || null) as DomainParty })}
                className={INPUT}
              >
                {PARTY_OPTIONS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            {input[party] === "other" && (
              <input
                aria-label={`Company that ${what}`}
                placeholder={`Company that ${what}`}
                value={input[company] ?? ""}
                disabled={pending}
                onChange={(event) => set({ [company]: event.target.value })}
                className={INPUT}
              />
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={cancel ? PRIMARY : SECONDARY}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {cancel && (
          <button type="button" disabled={pending} onClick={cancel} className={SECONDARY}>
            Cancel
          </button>
        )}
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}
