// PROTOTYPE, throwaway. Variant C, Leads: the Client view opens on people, not calls. One card per
// Lead (PROTOTYPE assumption: one caller number is one Lead; #8 is open), newest contact first,
// with how many Messages, their Sources and whether they're waiting on a call back. Picking one
// shows that Lead's Messages as a timeline, each step saying whether it was imported or came in
// live. With `band` it is D: the same, under B's headline band. Each timeline keeps an empty
// Outcome slot for the later Jobs CRM read (Job, Match); "Last call missed" replaces "waiting on a
// call back" (#39, 2026-10-20).
import { BriefcaseBusiness, FileSpreadsheet, Radio, Search } from "lucide-react";
import { HeadlineBand } from "./variant-b-overview";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  ContactChip,
  contactOf,
  reachedLater,
  DAY_MS,
  NOW,
  StatusPill,
  kindOf,
  leadsOf,
  length,
  origin,
  phone,
  when,
  type Lead,
  type ViewProps,
} from "./shared";

type Filter = "all" | "waiting" | "new" | "repeat";

export function VariantC({ band, ...props }: ViewProps & { band?: boolean }) {
  const { messages, sourceOf } = props;
  const leads = useMemo(() => leadsOf(messages, sourceOf), [messages, sourceOf]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(leads[0]?.key ?? null);

  const waiting = (l: Lead) => kindOf(l.last) === "missed";
  const isNew = (l: Lead) => l.first.at.getTime() >= NOW.getTime() - 7 * DAY_MS;
  const counts: Record<Filter, number> = {
    all: leads.length,
    waiting: leads.filter(waiting).length,
    new: leads.filter(isNew).length,
    repeat: leads.filter((l) => l.messages.length > 1).length,
  };
  const digits = query.replace(/\D/g, "");
  const shown = leads.filter(
    (l) =>
      (filter === "all" ||
        (filter === "waiting" && waiting(l)) ||
        (filter === "new" && isNew(l)) ||
        (filter === "repeat" && l.messages.length > 1)) &&
      (!digits || (l.number ?? "").includes(digits)),
  );
  const open = leads.find((l) => l.key === openKey) ?? null;

  const tab = (key: Filter, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setFilter(key)}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium",
        filter === key ? "bg-white text-zinc-900 shadow" : "text-zinc-600 hover:text-zinc-900",
      )}
    >
      {label} <span className="tabular-nums opacity-60">{counts[key]}</span>
    </button>
  );

  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      {band && <HeadlineBand {...props} />}
      <div className="min-h-[calc(100vh-9.5rem)] bg-zinc-200/70 px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg bg-zinc-300/70 p-1">
            {tab("all", "All Leads")}
            {tab("waiting", "Last call missed")}
            {tab("new", "New this week")}
            {tab("repeat", "Called more than once")}
          </div>
          <label className="relative ml-auto">
            <Search className="absolute left-2.5 top-2.5 size-4 text-zinc-400" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a number"
              className="h-9 w-56 rounded-lg border border-zinc-300 bg-white pl-8 pr-3 text-sm"
            />
          </label>
        </div>

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <ul className="space-y-2">
            {shown.slice(0, 80).map((lead) => (
              <li key={lead.key}>
                <button
                  type="button"
                  onClick={() => setOpenKey(lead.key)}
                  className={cn(
                    "w-full rounded-xl p-4 text-left shadow-sm transition",
                    openKey === lead.key
                      ? "bg-zinc-900 text-white"
                      : "bg-white hover:ring-2 hover:ring-zinc-300",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-base font-semibold tabular-nums">
                      {phone(lead.number)}
                    </span>
                    {waiting(lead) && (
                      <span className="rounded bg-rose-600 px-1.5 py-0.5 text-xs font-medium text-white">
                        Last call missed
                      </span>
                    )}
                    {isNew(lead) && (
                      <span className="rounded bg-sky-600 px-1.5 py-0.5 text-xs font-medium text-white">
                        New
                      </span>
                    )}
                    <span
                      className={cn(
                        "ml-auto text-xs tabular-nums",
                        openKey === lead.key ? "text-zinc-400" : "text-zinc-500",
                      )}
                    >
                      {when(lead.last)}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm",
                      openKey === lead.key ? "text-zinc-300" : "text-zinc-600",
                    )}
                  >
                    <span className="tabular-nums">
                      {lead.messages.length} {lead.messages.length === 1 ? "call" : "calls"}
                    </span>
                    <span>since {when(lead.first).split(",")[0]}</span>
                    <span className="truncate">{lead.sources.join(", ")}</span>
                  </div>
                </button>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="rounded-xl bg-white p-8 text-center text-sm text-zinc-500">
                No Leads here.
              </li>
            )}
            {shown.length > 80 && (
              <li className="p-2 text-center text-xs text-zinc-600">
                Showing the newest 80 of {shown.length}.
              </li>
            )}
          </ul>

          {open && <Timeline lead={open} sourceOf={sourceOf} />}
        </div>
      </div>
    </div>
  );
}

// Exported for E, which adds the contact state and strikes out missed calls reached later.
export function Timeline({ lead, sourceOf }: { lead: Lead; sourceOf: ViewProps["sourceOf"] }) {
  return (
    <section className="sticky top-0 overflow-hidden rounded-xl bg-white shadow">
      <header className="bg-sky-700 px-5 py-4 text-white">
        <p className="text-xs uppercase tracking-wide text-sky-200">Lead</p>
        <p className="mt-0.5 text-xl font-semibold tabular-nums">{phone(lead.number)}</p>
        <p className="text-sm text-sky-100">
          {lead.messages.length} {lead.messages.length === 1 ? "Message" : "Messages"} · first{" "}
          {when(lead.first)} · last {when(lead.last)}
        </p>
      </header>
      <div className="mx-5 mt-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Contact</span>
        <ContactChip contact={contactOf(lead)} />
        {contactOf(lead) === "not-reached" && (
          <span className="text-xs text-zinc-500">
            as far as CallSling knows; a call back from the Client's own phone isn't seen
          </span>
        )}
      </div>
      <div className="mx-5 mt-3 flex items-start gap-3 rounded-lg border border-dashed border-zinc-300 p-3 text-sm">
        <BriefcaseBusiness className="mt-0.5 size-4 shrink-0 text-zinc-400" aria-hidden />
        <div>
          <p className="font-medium">Outcome: not known yet</p>
          <p className="text-xs text-zinc-500">
            Whether this Lead became a Job, read from the Client's Jobs CRM in a later effort.
          </p>
        </div>
      </div>
      <ol className="relative px-5 py-5">
        <span className="absolute bottom-5 left-[1.95rem] top-5 w-px bg-zinc-200" aria-hidden />
        {lead.messages.map((m) => (
          <li key={m.key} className="relative flex gap-4 pb-5 last:pb-0">
            <span
              className={cn(
                "relative z-10 mt-1 size-3 shrink-0 rounded-full ring-4 ring-white",
                kindOf(m) === "missed"
                  ? "bg-rose-500"
                  : kindOf(m) === "answered"
                    ? "bg-emerald-600"
                    : "bg-zinc-400",
              )}
              style={{ marginLeft: "0.3rem" }}
            />
            <div className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">Call</span>
                {reachedLater(lead, m) ? (
                  <>
                    <span className="line-through decoration-2 opacity-60">
                      <StatusPill message={m} />
                    </span>
                    <span className="text-xs font-medium text-emerald-700">reached later</span>
                  </>
                ) : (
                  <StatusPill message={m} />
                )}
                {length(m) && <span className="tabular-nums text-zinc-600">{length(m)}</span>}
                <span className="ml-auto text-xs tabular-nums text-zinc-500">{when(m)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
                <span>Source: {sourceOf(m)}</span>
                <span>Called {phone(m.trackingNumber)}</span>
                <span className="inline-flex items-center gap-1">
                  {origin(m) === "imported" ? (
                    <>
                      <FileSpreadsheet className="size-3.5" aria-hidden /> Imported
                    </>
                  ) : (
                    <>
                      <Radio className="size-3.5" aria-hidden /> Live
                    </>
                  )}
                </span>
                {m.recordingUrl && (
                  <a
                    href={m.recordingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-sky-700 underline underline-offset-2"
                  >
                    Recording
                  </a>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
