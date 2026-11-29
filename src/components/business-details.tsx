import { useId, useState, type SubmitEvent, type ReactNode } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useSetBusinessDetail, useSetClientActive } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { businessDetails, tidyDetail, type BusinessDetail, type Client } from "@/lib/clients";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const LINK =
  "text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40";

export function BusinessDetails({
  client,
  clientSites,
}: {
  client: Client;
  clientSites: ReactNode;
}) {
  return (
    <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      <ActiveLine client={client} />
      {businessDetails(client).map((detail) => (
        <DetailLine key={detail.key} client={client} detail={detail} />
      ))}
      <Line label="Client sites">{clientSites}</Line>
    </div>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  const heading = useId();
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
    >
      <h3 id={heading} className="text-sm font-medium">
        {label}
      </h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function ActiveLine({ client }: { client: Client }) {
  const [problem, setProblem] = useState<string | null>(null);
  const setActive = useSetClientActive();

  async function toggle() {
    setProblem(null);
    try {
      await setActive.mutateAsync({ id: client.id, active: !client.active });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <Line label="Status">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {client.active ? <span>Active</span> : <InactiveBadge />}
        <button
          type="button"
          disabled={setActive.isPending}
          onClick={() => void toggle()}
          className={LINK}
        >
          {setActive.isPending ? "Saving…" : client.active ? "Mark inactive" : "Mark active"}
        </button>
      </div>
      {!client.active && (
        <p className="mt-0.5 text-xs text-zinc-500">
          We no longer work for this Client. Its Messages are still captured and kept.
        </p>
      )}
      {problem !== null && problem !== "" && <FieldProblem message={problem} />}
    </Line>
  );
}

function DetailLine({ client, detail }: { client: Client; detail: BusinessDetail }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(detail.value ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const save = useSetBusinessDetail();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tidyDetail(value) === detail.value) {
      setEditing(false);
      return;
    }
    setProblem(null);
    try {
      await save.mutateAsync({ id: client.id, key: detail.key, value });
      setEditing(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <Line label={detail.label}>
      {editing ? (
        <form onSubmit={(event) => void submit(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={`${detail.label} of ${client.name}`}
            value={value}
            disabled={save.isPending}
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(null);
            }}
            className={INPUT}
          />
          <button type="submit" disabled={save.isPending} className={PRIMARY}>
            {save.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => {
              setEditing(false);
              setProblem(null);
            }}
            className={SECONDARY}
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={detail.value === null ? "italic text-zinc-500" : "wrap-break-word"}>
            {detail.shown}
          </span>
          <button
            type="button"
            aria-label={`Change ${detail.label}`}
            // The Clients may have reloaded since the line was drawn.
            onClick={() => {
              setValue(detail.value ?? "");
              setEditing(true);
            }}
            className={LINK}
          >
            Change
          </button>
        </div>
      )}
      {editing && <p className="mt-1 text-xs text-zinc-500">Leave it blank for None yet.</p>}
      {problem !== null && problem !== "" && <FieldProblem message={problem} />}
    </Line>
  );
}

export function InactiveBadge() {
  return (
    <span className="w-fit rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700">
      Inactive
    </span>
  );
}
