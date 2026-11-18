// The Global recipients (#115): who gets every Client's Messages. The Global page adds them,
// changes them and switches them on or off; each Client's config page lists them as they are. No
// one is removed: switching one off keeps their settings. The database logs each change in
// Global's History.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import {
  useAddGlobalRecipient,
  useChangeRecipient,
  useSwitchRecipient,
} from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import {
  CHANNELS,
  channelsText,
  recipientProblem,
  type Channel,
  type RecipientInput,
  type RecipientRow,
} from "@/lib/recipients";
import { cn } from "@/lib/utils";

const INPUT =
  "min-w-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const LINK =
  "text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40";

// As each Client's config page shows them: read-only.
export function RecipientList({ recipients }: { recipients: RecipientRow[] }) {
  if (recipients.length === 0) return <p className="text-sm italic text-zinc-500">None yet</p>;
  return (
    <ul className="space-y-1.5">
      {recipients.map((r) => (
        <li key={r.id} aria-label={r.name}>
          <Summary recipient={r} />
        </li>
      ))}
    </ul>
  );
}

// As the Global page shows them: each one changed or switched in place, and another added.
export function GlobalRecipients({ recipients }: { recipients: RecipientRow[] }) {
  return (
    <div className="space-y-3">
      {recipients.length === 0 ? (
        <p className="text-sm italic text-zinc-500">None yet</p>
      ) : (
        <ul className="space-y-2">
          {recipients.map((r) => (
            <EditableRecipient key={r.id} recipient={r} />
          ))}
        </ul>
      )}
      <AddRecipient />
    </div>
  );
}

function Summary({ recipient: r }: { recipient: RecipientRow }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
      <span className="font-medium">{r.name}</span>
      <span className="font-mono wrap-break-word">
        {r.how} {r.address}
      </span>
      <span className="text-zinc-500">· {channelsText(r.channels)}</span>
      <span
        className={cn(
          "rounded px-1.5 py-0.5 text-xs",
          r.switched_on
            ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100"
            : "bg-zinc-100 text-zinc-600",
        )}
      >
        {r.switched_on ? "On" : "Off"}
      </span>
    </div>
  );
}

function EditableRecipient({ recipient: r }: { recipient: RecipientRow }) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeRecipient();
  const switchIt = useSwitchRecipient();
  const busy = change.isPending || switchIt.isPending;

  async function flip() {
    setProblem(null);
    try {
      await switchIt.mutateAsync({ id: r.id, on: !r.switched_on });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  if (editing)
    return (
      <li aria-label={r.name}>
        <RecipientForm
          label={`Change ${r.name}`}
          initial={r}
          submit={change.isPending ? "Saving…" : "Save"}
          pending={change.isPending}
          save={async (input) => {
            await change.mutateAsync({ id: r.id, ...input });
            setEditing(false);
          }}
          cancel={() => setEditing(false)}
        />
      </li>
    );
  return (
    <li aria-label={r.name}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Summary recipient={r} />
        <button
          type="button"
          aria-label={`Change ${r.name}`}
          disabled={busy}
          onClick={() => setEditing(true)}
          className={LINK}
        >
          Change
        </button>
        <button
          type="button"
          aria-label={`Switch ${r.name} ${r.switched_on ? "off" : "on"}`}
          disabled={busy}
          onClick={() => void flip()}
          className={LINK}
        >
          {switchIt.isPending ? "Switching…" : `Switch ${r.switched_on ? "off" : "on"}`}
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </li>
  );
}

function AddRecipient() {
  const add = useAddGlobalRecipient();
  // A new key empties the form once a recipient is added.
  const [round, setRound] = useState(0);
  return (
    <RecipientForm
      key={round}
      label="Add a Global recipient"
      initial={{ name: "", how: "email", address: "", channels: [...CHANNELS] }}
      submit={add.isPending ? "Adding…" : "Add recipient"}
      pending={add.isPending}
      save={async (input) => {
        await add.mutateAsync(input);
        setRound((n) => n + 1);
      }}
    />
  );
}

// A recipient's name, how they are reached with the address or number, and Channels, checked for
// shape before it is saved. A refused save says why under the form.
function RecipientForm({
  label,
  initial,
  submit,
  pending,
  save,
  cancel,
}: {
  label: string;
  initial: RecipientInput;
  submit: string;
  pending: boolean;
  save: (input: RecipientInput) => Promise<void>;
  cancel?: () => void;
}) {
  const [input, setInput] = useState<RecipientInput>(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<RecipientInput>) => {
    setInput((was) => ({ ...was, ...change }));
    setProblem(null);
  };
  const toggle = (channel: Channel, on: boolean) =>
    set({
      channels: CHANNELS.filter((c) => (c === channel ? on : input.channels.includes(c))),
    });

  async function submitIt(event: FormEvent) {
    event.preventDefault();
    const refused = recipientProblem(input);
    setProblem(refused);
    if (refused) return;
    try {
      await save(input);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  const email = input.how === "email";
  return (
    <form
      aria-label={label}
      onSubmit={(event) => void submitIt(event)}
      className="space-y-2 rounded-lg border border-zinc-200 p-3"
    >
      <p className="text-xs font-medium text-zinc-700">{label}</p>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1.5fr)]">
        <label className="grid gap-1 text-xs text-zinc-600">
          Name
          <input
            value={input.name}
            disabled={pending}
            onChange={(event) => set({ name: event.target.value })}
            className={INPUT}
          />
        </label>
        <label className="grid gap-1 text-xs text-zinc-600">
          How
          <select
            value={input.how}
            disabled={pending}
            onChange={(event) => set({ how: event.target.value as RecipientInput["how"] })}
            className={INPUT}
          >
            <option value="email">Email</option>
            <option value="text">Text</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-zinc-600">
          {email ? "Email address" : "Phone number"}
          <input
            value={input.address}
            disabled={pending}
            // Text, not type="email": the browser's own check would stop the form before ours says why.
            inputMode={email ? "email" : "tel"}
            placeholder={email ? "copies@example.com" : "(214) 555-0100"}
            onChange={(event) => set({ address: event.target.value })}
            className={INPUT}
          />
        </label>
      </div>
      <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <legend className="mb-1 text-xs text-zinc-600">Channels</legend>
        {CHANNELS.map((channel) => (
          <label key={channel} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={input.channels.includes(channel)}
              disabled={pending}
              onChange={(event) => toggle(channel, event.target.checked)}
            />
            {channel}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={cancel ? PRIMARY : SECONDARY}>
          {submit}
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
