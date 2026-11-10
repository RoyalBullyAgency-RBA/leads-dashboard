// A Client's Facts on its config page (#187, spec #186 stories 1–6, 8–11, 13–16, 25): each one None
// yet, None with a reason, or a value Suggested or Confirmed, with its source, a proof link that
// opens, who entered it and when, and who confirmed it. A changed value goes back to Suggested;
// the database does that, and logs every change in the Client's History. The business names here
// are never the app's own name for the Client, which stays under Name.
import { format } from "date-fns";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FieldProblem } from "@/components/field-problem";
import {
  useConfirmFact,
  useRemoveFact,
  useSaveFactNone,
  useSaveFactValue,
} from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import {
  BUSINESS_TYPES,
  confirmationProblem,
  factNoneProblem,
  factValueInput,
  type Fact,
  type FactRow,
} from "@/lib/facts";
import { cn } from "@/lib/utils";

const INPUT =
  "w-full min-w-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const LINK =
  "text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40";

const when = (at: string) => format(new Date(at), "d MMM yyyy");

export function ClientFacts({ clientId, facts }: { clientId: string; facts: Fact[] }) {
  return (
    <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {facts.map((fact) => (
        <FactLine key={fact.key} clientId={clientId} fact={fact} />
      ))}
    </div>
  );
}

type Mode = "view" | "edit" | "confirm";

function FactLine({ clientId, fact }: { clientId: string; fact: Fact }) {
  const heading = useId();
  const [mode, setMode] = useState<Mode>("view");
  const [problem, setProblem] = useState<string | null>(null);
  const remove = useRemoveFact();

  async function removeIt() {
    if (!fact.row) return;
    setProblem(null);
    try {
      await remove.mutateAsync(fact.row);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  const done = () => setMode("view");
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
    >
      <div>
        <h3 id={heading} className="text-sm font-medium">
          {fact.label}
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">{fact.hint}</p>
      </div>
      <div className="min-w-0">
        {mode === "edit" ? (
          <FactEditor clientId={clientId} fact={fact} done={done} />
        ) : (
          <>
            <FactShown fact={fact} />
            {mode === "confirm" && fact.row ? (
              <ConfirmForm opened={fact.row} label={fact.label} done={done} />
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-3">
                <button
                  type="button"
                  aria-label={`${fact.row ? "Change" : "Add"} ${fact.label}`}
                  onClick={() => {
                    setProblem(null);
                    setMode("edit");
                  }}
                  className={LINK}
                >
                  {fact.row ? "Change" : "Add"}
                </button>
                {fact.state === "suggested" && (
                  <button
                    type="button"
                    aria-label={`Mark ${fact.label} Confirmed`}
                    onClick={() => {
                      setProblem(null);
                      setMode("confirm");
                    }}
                    className={LINK}
                  >
                    Mark Confirmed
                  </button>
                )}
                {fact.row && (
                  <button
                    type="button"
                    aria-label={`Remove ${fact.label}`}
                    disabled={remove.isPending}
                    onClick={() => void removeIt()}
                    className={LINK}
                  >
                    {remove.isPending ? "Removing…" : "Remove"}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {problem && <FieldProblem message={problem} />}
      </div>
    </div>
  );
}

function FactShown({ fact }: { fact: Fact }) {
  if (fact.state === "none yet") return <p className="text-sm italic text-zinc-500">None yet</p>;
  const entered = (
    <p className="text-xs text-zinc-500">
      Entered by {fact.enteredBy ?? "someone outside the app"}, {when(fact.enteredAt)}
    </p>
  );
  if (fact.state === "none")
    return (
      <div className="space-y-0.5">
        <p className="text-sm">
          None <span className="text-zinc-500">· {fact.reason}</span>
        </p>
        {entered}
      </div>
    );
  return (
    <div className="space-y-0.5">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="wrap-break-word">{fact.value}</span>
        <FactStatus state={fact.state} />
      </p>
      {(fact.source || fact.proofUrl) && (
        <p className="text-xs text-zinc-500">
          {fact.source && <>Source: {fact.source}</>}
          {fact.source && fact.proofUrl && " · "}
          {fact.proofUrl && (
            <a
              href={fact.proofUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-zinc-700 underline underline-offset-2"
            >
              Proof
            </a>
          )}
        </p>
      )}
      {entered}
      {fact.state === "confirmed" && fact.confirmedAt && (
        <p className="text-xs text-zinc-500">
          Confirmed by {fact.confirmedBy}, {when(fact.confirmedAt)}
        </p>
      )}
    </div>
  );
}

function FactStatus({ state }: { state: "suggested" | "confirmed" }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-xs",
        state === "confirmed"
          ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100"
          : "bg-amber-50 text-amber-900 ring-1 ring-amber-100",
      )}
    >
      {state === "confirmed" ? "Confirmed" : "Suggested"}
    </span>
  );
}

// A value with its source and proof link, or None with a reason. Saved, a value is Suggested.
function FactEditor({ clientId, fact, done }: { clientId: string; fact: Fact; done: () => void }) {
  const [none, setNone] = useState(fact.state === "none");
  const [value, setValue] = useState(
    fact.state === "suggested" || fact.state === "confirmed" ? fact.value : "",
  );
  const [source, setSource] = useState(
    fact.state === "suggested" || fact.state === "confirmed" ? (fact.source ?? "") : "",
  );
  const [proofUrl, setProofUrl] = useState(
    fact.state === "suggested" || fact.state === "confirmed" ? (fact.proofUrl ?? "") : "",
  );
  const [reason, setReason] = useState(fact.state === "none" ? fact.reason : "");
  const [problem, setProblem] = useState<string | null>(null);
  const saveValue = useSaveFactValue();
  const saveNone = useSaveFactNone();
  const pending = saveValue.isPending || saveNone.isPending;
  // The row as it was when the editor opened: a refetch meanwhile may bring someone else's change,
  // and the draft was typed over this one, so the write is guarded on it and refused if it moved
  // (#204, F4). No row seen means a new Fact, refused if one was added meanwhile.
  const [seen] = useState(fact.row);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    try {
      if (none) {
        const why = factNoneProblem(reason);
        if (why) return setProblem(why);
        await saveNone.mutateAsync({ clientId, key: fact.key, seen, reason });
      } else {
        const input = factValueInput(fact.key, { value, source, proofUrl });
        if (input.problem !== undefined) return setProblem(input.problem);
        await saveValue.mutateAsync({ clientId, key: fact.key, seen, write: input.write });
      }
      done();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  const clear = () => setProblem(null);
  const typed = (set: (value: string) => void) => (event: { target: { value: string } }) => {
    set(event.target.value);
    clear();
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2">
      <fieldset className="flex gap-4 text-sm" disabled={pending}>
        <legend className="sr-only">What {fact.label} is</legend>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            checked={!none}
            onChange={() => {
              setNone(false);
              clear();
            }}
          />
          A value
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            checked={none}
            onChange={() => {
              setNone(true);
              clear();
            }}
          />
          None
        </label>
      </fieldset>
      {none ? (
        <Labelled label="Why it's None">
          <input
            value={reason}
            disabled={pending}
            placeholder="Site run by another vendor"
            onChange={typed(setReason)}
            className={INPUT}
          />
        </Labelled>
      ) : (
        <>
          <Labelled label={fact.label}>
            {fact.input === "choice" ? (
              <select value={value} disabled={pending} onChange={typed(setValue)} className={INPUT}>
                <option value="">Pick one…</option>
                {BUSINESS_TYPES.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            ) : (
              <input
                value={value}
                disabled={pending}
                placeholder={fact.placeholder}
                onChange={typed(setValue)}
                className={INPUT}
              />
            )}
          </Labelled>
          <Labelled label="Source">
            <input
              value={source}
              disabled={pending}
              placeholder="Texas Comptroller"
              onChange={typed(setSource)}
              className={INPUT}
            />
          </Labelled>
          <Labelled label="Proof link">
            <input
              inputMode="url"
              value={proofUrl}
              disabled={pending}
              placeholder="https://"
              onChange={typed(setProofUrl)}
              className={INPUT}
            />
          </Labelled>
          <p className="text-xs text-zinc-500">Saved, it is Suggested until someone confirms it.</p>
        </>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={pending} onClick={done} className={SECONDARY}>
          Cancel
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-zinc-700">{label}</span>
      {children}
    </label>
  );
}

// Who said yes: the Client, Michael, a document. The database dates it.
// It confirms the row shown when it opened, not one a refetch brought meanwhile (#204, F4).
function ConfirmForm({
  opened,
  label,
  done,
}: {
  opened: FactRow;
  label: string;
  done: () => void;
}) {
  const [seen] = useState(opened);
  const [confirmedBy, setConfirmedBy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useConfirmFact();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const why = confirmationProblem(confirmedBy);
    if (why) return setProblem(why);
    setProblem(null);
    try {
      await confirm.mutateAsync({ seen, confirmedBy });
      done();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-2 space-y-2">
      <Labelled label={`Who confirmed the ${label}?`}>
        <input
          value={confirmedBy}
          disabled={confirm.isPending}
          placeholder="Michael, the Client, the EIN letter"
          onChange={(e) => {
            setConfirmedBy(e.target.value);
            setProblem(null);
          }}
          className={INPUT}
        />
      </Labelled>
      <div className="flex gap-2">
        <button type="submit" disabled={confirm.isPending} className={PRIMARY}>
          {confirm.isPending ? "Saving…" : "Confirm"}
        </button>
        <button type="button" disabled={confirm.isPending} onClick={done} className={SECONDARY}>
          Cancel
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}
