// Where a Facade phone or a Facade email is shown, set on its Client's config page (#112, #114):
// each place with Remove, its Source, its flags, and a place to add. Shown in two places, or on another Client's
// site, is flagged and still saved (#102, story 28). The database logs each change in the Client's
// History.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useAddWhereShown, useRemoveWhereShown } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import { whereShown, type DomainRow, type ShownPlace, type ShownTarget } from "@/lib/contacts";
import {
  WHERE_SHOWN_KINDS,
  whereShownProblem,
  type WhereShownKind,
  type WhereShownRow,
} from "@/lib/where-shown";

const INPUT =
  "min-w-0 rounded-lg border border-zinc-200 px-2.5 py-1 text-sm font-normal text-zinc-900 outline-none focus:border-zinc-400 disabled:opacity-60";
const LABEL = "flex min-w-0 flex-col gap-1 text-xs font-medium text-zinc-600";

export type PlacesData = { rows: WhereShownRow[]; domains: DomainRow[]; clients: Client[] };

// `value` is the number or address, which names the group and its controls.
export function WhereShown({
  target,
  value,
  clientId,
  data,
}: {
  target: ShownTarget;
  value: string;
  clientId: string;
  data: PlacesData;
}) {
  const shown = whereShown({ target, value, clientId, ...data });
  return (
    <div role="group" aria-label={`Where ${value} is shown`} className="mt-1 space-y-1.5 pl-1">
      <p className="text-xs text-zinc-500">
        Source: <span className="text-zinc-800">{shown.source}</span>
      </p>
      {shown.flags.map((flag) => (
        <p
          key={flag}
          className="w-fit rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900 ring-1 ring-amber-100"
        >
          ⚑ {flag}
        </p>
      ))}
      {shown.places.length === 0 ? (
        <p className="text-xs italic text-zinc-500">Shown nowhere yet</p>
      ) : (
        <ul className="space-y-1">
          {shown.places.map((place) => (
            <Place key={place.row.id} place={place} value={value} />
          ))}
        </ul>
      )}
      <AddPlace target={target} value={value} clientId={clientId} data={data} />
    </div>
  );
}

function Place({ place, value }: { place: ShownPlace; value: string }) {
  const remove = useRemoveWhereShown();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <li className="text-sm">
      <span className="wrap-break-word">{place.place}</span>{" "}
      <button
        type="button"
        aria-label={`Remove ${place.place} from ${value}`}
        disabled={remove.isPending}
        onClick={() => {
          setProblem(null);
          remove.mutateAsync(place.row.id).catch((error) => setProblem(errorMessage(error)));
        }}
        className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
      >
        {remove.isPending ? "Removing…" : "Remove"}
      </button>
      {problem && <FieldProblem message={problem} />}
    </li>
  );
}

// The Client sites any Client has: its own first, then the others', named with their Client, so
// one on another Client's site can be recorded and flagged.
function siteChoices({ domains, clients }: PlacesData, clientId: string) {
  const sites = domains.filter((d) => d.role !== "facade_domain");
  const name = (d: DomainRow) =>
    d.client_id === clientId
      ? d.name
      : `${d.name} (${clients.find((c) => c.id === d.client_id)?.name ?? "another Client"})`;
  return [
    ...sites.filter((d) => d.client_id === clientId),
    ...sites.filter((d) => d.client_id !== clientId),
  ].map((d) => ({ id: d.id, name: name(d) }));
}

function AddPlace({
  target,
  value,
  clientId,
  data,
}: {
  target: ShownTarget;
  value: string;
  clientId: string;
  data: PlacesData;
}) {
  const sites = siteChoices(data, clientId);
  const [kind, setKind] = useState<WhereShownKind>("client_site");
  // null until a site is picked; "" is "Domain not set".
  const [domainId, setDomainId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = useAddWhereShown();
  // The Client's own first site, until another is picked.
  const site = domainId ?? sites[0]?.id ?? "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = {
      tracking_number_id: "trackingNumberId" in target ? target.trackingNumberId : null,
      contact_id: "contactId" in target ? target.contactId : null,
      kind,
      domain_id: kind === "client_site" ? site || null : null,
      note,
    };
    const refused = whereShownProblem(input);
    setProblem(refused);
    if (refused) return;
    try {
      await add.mutateAsync(input);
      setNote("");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form
      aria-label={`Add where ${value} is shown`}
      onSubmit={(event) => void submit(event)}
      className="flex flex-wrap items-end gap-2"
    >
      <label className={LABEL}>
        Shown on
        <select
          aria-label="Shown on"
          value={kind}
          disabled={add.isPending}
          onChange={(event) => {
            setKind(event.target.value as WhereShownKind);
            setProblem(null);
          }}
          className={INPUT}
        >
          {Object.entries(WHERE_SHOWN_KINDS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {kind === "client_site" && (
        <label className={LABEL}>
          Site
          <select
            aria-label="Site"
            value={site}
            disabled={add.isPending}
            onChange={(event) => setDomainId(event.target.value)}
            className={INPUT}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="">Domain not set</option>
          </select>
        </label>
      )}
      <label className={LABEL}>
        {kind === "other" ? "Where" : "Note"}
        <input
          aria-label={kind === "other" ? "Where" : "Note"}
          value={note}
          placeholder={kind === "other" ? "Van wrap" : "Optional"}
          disabled={add.isPending}
          onChange={(event) => {
            setNote(event.target.value);
            setProblem(null);
          }}
          className={INPUT}
        />
      </label>
      <button
        type="submit"
        disabled={add.isPending}
        className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
      >
        {add.isPending ? "Adding…" : "Add"}
      </button>
      {problem && (
        <div className="w-full">
          <FieldProblem message={problem} />
        </div>
      )}
    </form>
  );
}
