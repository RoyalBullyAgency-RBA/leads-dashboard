// A Client's Facade emails, edited on its config page by Facade domain (#114): each Facade domain
// with catch-all on, and its addresses, each with where it forwards on our server today (the server
// read's, until the app forwards), the Facade email checks, which haven't run yet, and where it is
// shown. An address can be changed or removed, and another added on one of the Client's Facade
// domains; the database refuses one on any other domain. Each change is in the Client's History.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { WhereShown, type PlacesData } from "@/components/where-shown";
import { useAddContact, useChangeContact, useRemoveContact } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import {
  facadeEmailGroups,
  facadeEmailProblem,
  type ContactRow,
  type DomainRow,
  type FacadeEmail,
} from "@/lib/contacts";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";

// `rows` is every Client's contacts and `domains` every Client's domains; `places` is null until
// where they are shown has loaded.
export function FacadeEmails({
  clientId,
  rows,
  domains,
  clients,
  places,
}: {
  clientId: string;
  rows: ContactRow[];
  domains: DomainRow[];
  clients: Client[];
  places: PlacesData | null;
}) {
  const groups = facadeEmailGroups(rows, domains, clientId);
  const mine = groups.flatMap((g) => g.addresses);
  const problemOf = (value: string, changing?: string) =>
    facadeEmailProblem(value, mine, domains, clients, clientId, changing);
  if (groups.length === 0)
    return (
      <p className="text-sm italic text-zinc-500">
        None yet. No Facade domain yet: add one under Domains, with a Facade domain role.
      </p>
    );
  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <div key={group.domain} role="group" aria-label={`Facade domain ${group.domain}`}>
          <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="font-mono text-zinc-700">{group.domain}</span>
            {group.catchAll ? (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-900 ring-1 ring-emerald-100">
                catch-all {group.catchAll}
              </span>
            ) : (
              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900 ring-1 ring-amber-100">
                ⚑ Not one of this Client's Facade domains
              </span>
            )}
          </p>
          {group.addresses.length === 0 ? (
            <p className="mt-1 text-sm italic text-zinc-500">None yet</p>
          ) : (
            <ul className="mt-1 space-y-3">
              {group.addresses.map((address) => (
                <Address
                  key={address.id}
                  address={address}
                  clientId={clientId}
                  places={places}
                  problemOf={(value) => problemOf(value, address.id)}
                />
              ))}
            </ul>
          )}
        </div>
      ))}
      <AddFacadeEmail clientId={clientId} problemOf={problemOf} />
    </div>
  );
}

function Address({
  address,
  clientId,
  places,
  problemOf,
}: {
  address: FacadeEmail;
  clientId: string;
  places: PlacesData | null;
  problemOf: (value: string) => string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(address.value);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeContact();
  const remove = useRemoveContact();
  const busy = change.isPending || remove.isPending;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (value.trim() === address.value) return setEditing(false);
    const refused = problemOf(value);
    setProblem(refused);
    if (refused) return;
    try {
      await change.mutateAsync({ id: address.id, value });
      setEditing(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  async function removeIt() {
    setProblem(null);
    try {
      await remove.mutateAsync(address.id);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <li className="text-sm">
      {editing ? (
        <form onSubmit={(event) => void save(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={`Facade email ${address.value}`}
            value={value}
            disabled={busy}
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(null);
            }}
            className={INPUT}
          />
          <button type="submit" disabled={busy} className={PRIMARY}>
            {change.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              setValue(address.value);
              setProblem(null);
            }}
            className={SECONDARY}
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono wrap-break-word">{address.value}</span>
          {address.unconfirmed && (
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900 ring-1 ring-amber-100">
              unconfirmed
            </span>
          )}
          <button
            type="button"
            aria-label={`Change ${address.value}`}
            disabled={busy}
            onClick={() => setEditing(true)}
            className="text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40"
          >
            Change
          </button>
          <button
            type="button"
            aria-label={`Remove ${address.value}`}
            disabled={busy}
            onClick={() => void removeIt()}
            className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
          >
            {remove.isPending ? "Removing…" : "Remove"}
          </button>
        </div>
      )}
      {problem && <FieldProblem message={problem} />}
      <p className="mt-0.5 text-xs wrap-break-word text-zinc-500">
        Forwards to {address.forwardsTo.join(", ") || "none yet"} on our server today
      </p>
      <p className="text-xs text-zinc-500">
        Forwarding: {address.checks.forwarding} · Verified: {address.checks.verified}
      </p>
      {places && (
        <WhereShown
          target={{ contactId: address.id }}
          value={address.value}
          clientId={clientId}
          data={places}
        />
      )}
    </li>
  );
}

function AddFacadeEmail({
  clientId,
  problemOf,
}: {
  clientId: string;
  problemOf: (value: string) => string | null;
}) {
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = useAddContact();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const refused = problemOf(value);
    setProblem(refused);
    if (refused) return;
    try {
      await add.mutateAsync({ clientId, kind: "facade_email", value });
      setValue("");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form aria-label="Add a Facade email" onSubmit={(event) => void submit(event)}>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Facade email"
          // Text, not type="email": the browser's own check would stop the form before ours says why.
          inputMode="email"
          placeholder="info@flyingcow.com"
          value={value}
          disabled={add.isPending}
          onChange={(event) => {
            setValue(event.target.value);
            setProblem(null);
          }}
          className={INPUT}
        />
        <button type="submit" disabled={add.isPending} className={SECONDARY}>
          {add.isPending ? "Adding…" : "Add"}
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}
