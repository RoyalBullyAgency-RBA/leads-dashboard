// A Client's Jobs CRM on its config page (#118): which one, how its Jobs come in and our access,
// saved together, and its key, which is set, replaced or removed but never shown again: the page
// only says when it was set and by whom. The database logs each change in the Client's History.
import { format } from "date-fns";
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { LoadError } from "@/components/message-list";
import { useChangeJobsCrm, useRemoveJobsCrmKey, useSetJobsCrmKey } from "@/hooks/use-client-writes";
import { errorMessage, useJobsCrmKeySet } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import { JOBS_ACCESS, JOBS_INTAKES, type JobsAccess, type JobsIntake } from "@/lib/jobs-crm";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const SELECT =
  "rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const LABEL = "grid gap-1 text-xs font-medium text-zinc-600";

export function JobsCrmSettings({ client }: { client: Client }) {
  return (
    <div className="space-y-4">
      {/* Saved values start the form again, so a change made elsewhere shows once it loads. */}
      <JobsCrmForm
        key={`${client.jobs_crm}|${client.jobs_intake}|${client.jobs_access}`}
        client={client}
      />
      <JobsCrmKey clientId={client.id} />
    </div>
  );
}

function JobsCrmForm({ client }: { client: Client }) {
  const [crm, setCrm] = useState(client.jobs_crm ?? "");
  const [intake, setIntake] = useState<JobsIntake>(client.jobs_intake);
  const [access, setAccess] = useState<JobsAccess>(client.jobs_access);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeJobsCrm();

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    try {
      await change.mutateAsync({
        id: client.id,
        jobs_crm: crm.trim() || null,
        jobs_intake: intake,
        jobs_access: access,
      });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form onSubmit={(event) => void save(event)}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <label className={LABEL}>
          Which Jobs CRM
          <input
            value={crm}
            placeholder="unknown"
            disabled={change.isPending}
            onChange={(event) => setCrm(event.target.value)}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          How Jobs come in
          <select
            value={intake}
            disabled={change.isPending}
            onChange={(event) => setIntake(event.target.value as JobsIntake)}
            className={SELECT}
          >
            {JOBS_INTAKES.map((value) => (
              <option key={value} value={value}>
                {value === "API"
                  ? "by API"
                  : value === "manual export"
                    ? "by manual export"
                    : value}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Our access
          <select
            value={access}
            disabled={change.isPending}
            onChange={(event) => setAccess(event.target.value as JobsAccess)}
            className={SELECT}
          >
            {JOBS_ACCESS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* Named for what it saves: the Client's name has its own Save on the page. */}
      <button
        type="submit"
        aria-label="Save the Jobs CRM"
        disabled={change.isPending}
        className={`${PRIMARY} mt-3`}
      >
        {change.isPending ? "Saving…" : "Save"}
      </button>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}

// The key itself never comes back from the database, so there is nothing of it to show.
function JobsCrmKey({ clientId }: { clientId: string }) {
  const keySet = useJobsCrmKeySet(clientId);
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const set = useSetJobsCrmKey();
  const remove = useRemoveJobsCrmKey();
  const busy = set.isPending || remove.isPending;
  const current = keySet.data ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!key.trim()) return setProblem("Type the Jobs CRM key.");
    setProblem(null);
    try {
      await set.mutateAsync({ clientId, key });
      setKey("");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  async function removeIt() {
    setProblem(null);
    try {
      await remove.mutateAsync(clientId);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  if (keySet.error) return <LoadError message={errorMessage(keySet.error)} />;
  if (keySet.data === undefined) return <p className="text-sm text-zinc-400">Loading…</p>;
  return (
    <div className="border-t border-zinc-100 pt-4">
      <p className="text-sm">
        {current ? (
          <>
            Key set on{" "}
            <time dateTime={current.set_at}>{format(new Date(current.set_at), "d MMM yyyy")}</time>{" "}
            {current.set_by ? `by ${current.set_by}` : "outside the app"}
          </>
        ) : (
          <span className="italic text-zinc-500">No key set</span>
        )}
      </p>
      <form onSubmit={(event) => void submit(event)} className="mt-2 flex flex-wrap gap-2">
        <input
          type="password"
          aria-label="Jobs CRM key"
          // Not offered to the browser's password manager, which would keep a copy.
          autoComplete="off"
          placeholder={current ? "A new key" : "The Client's key"}
          value={key}
          disabled={busy}
          onChange={(event) => {
            setKey(event.target.value);
            setProblem(null);
          }}
          className={INPUT}
        />
        <button type="submit" disabled={busy} className={SECONDARY}>
          {set.isPending ? "Saving…" : current ? "Replace key" : "Set key"}
        </button>
        {current && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void removeIt()}
            className="shrink-0 text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
          >
            {remove.isPending ? "Removing…" : "Remove key"}
          </button>
        )}
      </form>
      {problem && <FieldProblem message={problem} />}
    </div>
  );
}
