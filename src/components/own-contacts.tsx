import { useState, type SubmitEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import {
  useAddOwnContact,
  useChangeOwnContact,
  useRemoveOwnContact,
} from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { ownContactProblem, type Contact, type ContactField, type OwnKind } from "@/lib/contacts";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";

export function OwnContacts({ clientId, field }: { clientId: string; field: ContactField }) {
  const kind = field.kind as OwnKind;
  return (
    <div className="space-y-2">
      {field.contacts.length === 0 ? (
        <p className="text-sm italic text-zinc-500">{field.empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {saved(field.contacts).map((contact) => (
            <OwnContact
              key={contact.id}
              kind={kind}
              label={field.label}
              contact={contact}
              others={field.contacts}
            />
          ))}
        </ul>
      )}
      <AddOwnContact clientId={clientId} kind={kind} label={field.label} others={field.contacts} />
    </div>
  );
}

type SavedContact = Contact & { id: string };

// Own contacts are the app's own rows, so each has an id.
function saved(contacts: Contact[]): SavedContact[] {
  return contacts.flatMap(({ id, ...contact }) => (id === undefined ? [] : [{ ...contact, id }]));
}

function OwnContact({
  kind,
  label,
  contact,
  others,
}: {
  kind: OwnKind;
  label: string;
  contact: SavedContact;
  others: Contact[];
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(contact.value);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeOwnContact();
  const remove = useRemoveOwnContact();
  const busy = change.isPending || remove.isPending;

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (value.trim() === contact.value) {
      setEditing(false);
      return;
    }
    const refused = ownContactProblem(kind, value, others, contact.id);
    setProblem(refused);
    if (refused !== null && refused !== "") return;
    try {
      await change.mutateAsync({ id: contact.id, value });
      setEditing(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  async function removeIt() {
    setProblem(null);
    try {
      await remove.mutateAsync(contact.id);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  if (editing)
    return (
      <li>
        <form onSubmit={(event) => void save(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={`${label} ${contact.value}`}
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
              setValue(contact.value);
              setProblem(null);
            }}
            className={SECONDARY}
          >
            Cancel
          </button>
        </form>
        {problem !== null && problem !== "" && <FieldProblem message={problem} />}
      </li>
    );
  return (
    <li>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-mono wrap-break-word">{contact.value}</span>
        <button
          type="button"
          aria-label={`Change ${contact.value}`}
          disabled={busy}
          // The contacts may have reloaded since the row was first drawn.
          onClick={() => {
            setValue(contact.value);
            setEditing(true);
          }}
          className="text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40"
        >
          Change
        </button>
        <button
          type="button"
          aria-label={`Remove ${contact.value}`}
          disabled={busy}
          onClick={() => void removeIt()}
          className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
        >
          {remove.isPending ? "Removing…" : "Remove"}
        </button>
      </div>
      {problem !== null && problem !== "" && <FieldProblem message={problem} />}
    </li>
  );
}

function AddOwnContact({
  clientId,
  kind,
  label,
  others,
}: {
  clientId: string;
  kind: OwnKind;
  label: string;
  others: Contact[];
}) {
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = useAddOwnContact();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const refused = ownContactProblem(kind, value, others);
    setProblem(refused);
    if (refused !== null && refused !== "") return;
    try {
      await add.mutateAsync({ clientId, kind, value });
      setValue("");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={`Add an ${label}`}
          // Text, not type="email": the browser's own check would stop the form before ours says why.
          inputMode={kind === "own_email" ? "email" : "tel"}
          placeholder={kind === "own_email" ? "owner@example.com" : "(214) 555-0100"}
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
      {problem !== null && problem !== "" && <FieldProblem message={problem} />}
    </form>
  );
}
