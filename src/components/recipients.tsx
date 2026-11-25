// The recipients (#115, #116): who gets a Client's Messages, and the Global recipients, who get
// every Client's. The Global page adds the Global recipients, changes them and switches them on or
// off; none is removed, since switching one off keeps their settings. A Client's config page adds,
// changes, switches and removes the Client's own, and lists every Global recipient "from Global"
// with one switch: off for this Client. The database logs each change in History.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import {
  useAddRecipient,
  useChangeRecipient,
  useRemoveRecipient,
  useSwitchGlobalRecipientForClient,
  useSwitchRecipient,
} from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { CHANNELS, type Channel } from "@/lib/channels";
import {
  channelsText,
  recipientProblem,
  type ClientRecipients as ClientRecipientsView,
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
      <AddRecipient clientId={null} label="Add a Global recipient" />
    </div>
  );
}

// As a Client's config page shows them: its own, changed in place and removable, another added,
// then every Global recipient with its switch for this Client.
export function ClientRecipients({
  clientId,
  view,
}: {
  clientId: string;
  view: ClientRecipientsView;
}) {
  return (
    <div className="space-y-4">
      {view.own.length === 0 ? (
        <p className="text-sm italic text-zinc-500">None of its own yet</p>
      ) : (
        <ul aria-label="Its own" className="space-y-2">
          {view.own.map((r) => (
            <EditableRecipient key={r.id} recipient={r} removable />
          ))}
        </ul>
      )}
      <AddRecipient clientId={clientId} label="Add a recipient" />
      <div>
        <h3 className="text-xs font-medium text-zinc-600">From Global</h3>
        {view.fromGlobal.length === 0 ? (
          <p className="mt-1 text-sm italic text-zinc-500">None yet</p>
        ) : (
          <ul aria-label="From Global" className="mt-1 space-y-2">
            {view.fromGlobal.map(({ recipient, offHere }) => (
              <FromGlobal
                key={recipient.id}
                clientId={clientId}
                recipient={recipient}
                offHere={offHere}
              />
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-zinc-500">
          Set on the Global page; only whether one is off for this Client is set here.
        </p>
      </div>
    </div>
  );
}

// `offLabel` shows the recipient off for another reason, such as off for this Client alone.
function Summary({
  recipient: r,
  offLabel,
}: {
  recipient: RecipientRow;
  offLabel?: string | undefined;
}) {
  const on = r.switched_on && !offLabel;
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
          on
            ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100"
            : "bg-zinc-100 text-zinc-600",
        )}
      >
        {on ? "On" : (offLabel ?? "Off")}
      </span>
    </div>
  );
}

function FromGlobal({
  clientId,
  recipient: r,
  offHere,
}: {
  clientId: string;
  recipient: RecipientRow;
  offHere: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const switchHere = useSwitchGlobalRecipientForClient();

  async function flip() {
    setProblem(null);
    try {
      await switchHere.mutateAsync({ clientId, recipientId: r.id, off: !offHere });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <li aria-label={r.name}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {/* Off here wins over Global's own switch, so one state shows. */}
        <Summary recipient={r} offLabel={offHere ? "Off for this Client" : undefined} />
        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">from Global</span>
        <button
          type="button"
          aria-label={`Switch ${r.name} ${offHere ? "back on" : "off"} for this Client`}
          disabled={switchHere.isPending}
          onClick={() => void flip()}
          className={LINK}
        >
          {switchHere.isPending
            ? "Switching…"
            : offHere
              ? "Switch back on for this Client"
              : "Switch off for this Client"}
        </button>
      </div>
      {problem && <FieldProblem message={problem} />}
    </li>
  );
}

function EditableRecipient({
  recipient: r,
  removable = false,
}: {
  recipient: RecipientRow;
  removable?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeRecipient();
  const switchIt = useSwitchRecipient();
  const remove = useRemoveRecipient();
  const busy = change.isPending || switchIt.isPending || remove.isPending;

  async function run(write: () => Promise<unknown>) {
    setProblem(null);
    try {
      await write();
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
          onClick={() => void run(() => switchIt.mutateAsync({ id: r.id, on: !r.switched_on }))}
          className={LINK}
        >
          {switchIt.isPending ? "Switching…" : `Switch ${r.switched_on ? "off" : "on"}`}
        </button>
        {removable && (
          <button
            type="button"
            aria-label={`Remove ${r.name}`}
            disabled={busy}
            onClick={() => void run(() => remove.mutateAsync(r.id))}
            className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
          >
            {remove.isPending ? "Removing…" : "Remove"}
          </button>
        )}
      </div>
      {problem && <FieldProblem message={problem} />}
    </li>
  );
}

function AddRecipient({ clientId, label }: { clientId: string | null; label: string }) {
  const add = useAddRecipient();
  // A new key empties the form once a recipient is added.
  const [round, setRound] = useState(0);
  return (
    <RecipientForm
      key={round}
      label={label}
      initial={{ name: "", how: "email", address: "", channels: [...CHANNELS] }}
      submit={add.isPending ? "Adding…" : "Add recipient"}
      pending={add.isPending}
      save={async (input) => {
        await add.mutateAsync({ clientId, ...input });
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
