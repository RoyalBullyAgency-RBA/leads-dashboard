// A Client's platform links on its config page (#191, spec #186 stories 26–29): its Twilio
// subaccount, GHL location and Vapi assistant, each linked once by the platform's ID or marked None
// with a reason, and None yet until then. An ID another Client has is refused, naming that Client.
// The database logs each change in the Client's History.
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FieldProblem } from "@/components/field-problem";
import { LoadError } from "@/components/message-list";
import { useClearPlatformLink, useSetPlatformLink } from "@/hooks/use-client-writes";
import { errorMessage, usePlatformLinks } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import {
  checkLinkId,
  platformLinks,
  tidyReason,
  type Platform,
  type PlatformLink,
  type PlatformLinkRow,
} from "@/lib/platform-links";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";
const LINK =
  "text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40";

// What a reason for None usually says, as a hint.
const NONE_EXAMPLE: Record<Platform, string> = {
  twilio: "e.g. texts through another vendor",
  ghl: "e.g. not in GHL",
  vapi: "e.g. no voice agent",
};

export function PlatformLinks({ client, clients }: { client: Client; clients: Client[] }) {
  const links = usePlatformLinks();
  // A failed refresh leaves what was already read on the page.
  if (!links.data && links.error) return <LoadError message={errorMessage(links.error)} />;
  if (!links.data) return <p className="text-sm text-zinc-400">Loading…</p>;
  return (
    <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {platformLinks(links.data, client.id).map((link) => (
        <LinkLine
          key={link.platform}
          client={client}
          clients={clients}
          rows={links.data}
          link={link}
        />
      ))}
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

function LinkLine({
  client,
  clients,
  rows,
  link,
}: {
  client: Client;
  clients: Client[];
  rows: PlatformLinkRow[];
  link: PlatformLink;
}) {
  const [editing, setEditing] = useState<"id" | "none" | null>(null);
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = useSetPlatformLink();
  const clear = useClearPlatformLink();
  const pending = save.isPending || clear.isPending;
  const existing = link.state !== "none yet";

  function open(mode: "id" | "none") {
    // From the link shown now: the links may have reloaded since the line was drawn.
    setValue((mode === "id" ? link.externalId : link.noneReason) ?? "");
    setProblem(null);
    setEditing(mode);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    let next: { externalId: string } | { noneReason: string };
    if (editing === "id") {
      const checked = checkLinkId({
        platform: link.platform,
        typed: value,
        clientId: client.id,
        rows,
        clients,
      });
      if ("problem" in checked) return setProblem(checked.problem);
      if (checked.id === link.externalId) return setEditing(null);
      next = { externalId: checked.id };
    } else {
      const reason = tidyReason(value);
      if (!reason) return setProblem(`Say why ${client.name} has no ${link.label}.`);
      if (reason === link.noneReason) return setEditing(null);
      next = { noneReason: reason };
    }
    try {
      await save.mutateAsync({
        clientId: client.id,
        platform: link.platform,
        link: next,
        existing,
      });
      setEditing(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  async function clearLink() {
    setProblem(null);
    try {
      await clear.mutateAsync({ clientId: client.id, platform: link.platform });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  const inputLabel =
    editing === "id"
      ? `${link.label} ID of ${client.name}`
      : `Why ${client.name} has no ${link.label}`;

  return (
    <Line label={link.label}>
      {editing ? (
        <form onSubmit={(event) => void submit(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={inputLabel}
            value={value}
            placeholder={editing === "none" ? NONE_EXAMPLE[link.platform] : undefined}
            disabled={pending}
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(null);
            }}
            className={editing === "id" ? `${INPUT} font-mono` : INPUT}
          />
          <button type="submit" disabled={pending} className={PRIMARY}>
            {save.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setEditing(null);
              setProblem(null);
            }}
            className={SECONDARY}
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span
            className={link.state === "linked" ? "font-mono break-all" : "italic text-zinc-500"}
          >
            {link.shown}
          </span>
          <button
            type="button"
            aria-label={`${link.state === "linked" ? "Change" : "Link"} ${link.label}`}
            disabled={pending}
            onClick={() => open("id")}
            className={LINK}
          >
            {link.state === "linked" ? "Change" : "Link"}
          </button>
          <button
            type="button"
            aria-label={`Mark ${link.label} None`}
            disabled={pending}
            onClick={() => open("none")}
            className={LINK}
          >
            {link.state === "none" ? "Change reason" : "Mark None"}
          </button>
          {existing && (
            <button
              type="button"
              aria-label={`Clear ${link.label}`}
              disabled={pending}
              onClick={() => void clearLink()}
              className={LINK}
            >
              {clear.isPending ? "Clearing…" : "Clear"}
            </button>
          )}
        </div>
      )}
      {problem && <FieldProblem message={problem} />}
    </Line>
  );
}
