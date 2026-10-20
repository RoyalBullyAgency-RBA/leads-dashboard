// PROTOTYPE, throwaway. Variant E, "Is the funnel leaky?" (#39, Stefan, 2026-10-20): what a
// Client's view shows Michael first is whether people who called got reached. B's analytics on
// top, read as a funnel: the last 30 days' Leads split into Answered, Missed then reached, and Not
// reached yet (the leak). Then calls per week and by Source (with each Source's leak), then the
// Leads with one choice (everyone, or only the not reached), and D's timeline with the outcome on
// the right. "Where this comes from" stays at the bottom.
import { FileSpreadsheet, Radio } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { IMPORT_FILE } from "@/prototype/callsling-import/fake-imports";
import {
  CONTACT_LABEL,
  ContactChip,
  DAY_MS,
  NOW,
  contactOf,
  leadsOf,
  origin,
  phone,
  when,
  type Contact,
  type Lead,
  type ViewProps,
} from "./shared";
import { Panel, Tile, WeekBars } from "./variant-b-overview";
import { Timeline } from "./variant-c-leads";

const WEEKS = 26;
const ORDER: Contact[] = ["answered", "recovered", "not-reached", "unknown"];
const BAR: Record<Contact, string> = {
  answered: "bg-emerald-500",
  recovered: "bg-emerald-300",
  "not-reached": "bg-rose-500",
  unknown: "bg-zinc-500",
};

export function VariantE({ messages, sourceOf }: ViewProps) {
  const since = NOW.getTime() - 30 * DAY_MS;
  const leads = useMemo(() => leadsOf(messages, sourceOf), [messages, sourceOf]);
  // The period's Leads: anyone who called in the last 30 days, with their whole history.
  const recent = leads.filter((l) => l.last.at.getTime() >= since);
  const newLeads = recent.filter((l) => l.first.at.getTime() >= since).length;
  const counts = Object.fromEntries(
    ORDER.map((c) => [c, recent.filter((l) => contactOf(l) === c).length]),
  ) as Record<Contact, number>;
  const reached = counts.answered + counts.recovered;
  const pct = (n: number) => (recent.length ? Math.round((n / recent.length) * 100) : 0);

  const [onlyLeak, setOnlyLeak] = useState(false);
  const shown = onlyLeak ? recent.filter((l) => contactOf(l) === "not-reached") : recent;
  const [openKey, setOpenKey] = useState<string | null>(recent[0]?.key ?? null);
  const open = leads.find((l) => l.key === openKey) ?? null;

  const weeks = useMemo(() => {
    const start = NOW.getTime() - WEEKS * 7 * DAY_MS;
    const out = Array.from({ length: WEEKS }, (_, i) => ({
      from: new Date(start + i * 7 * DAY_MS),
      calls: 0,
    }));
    for (const m of messages) {
      const i = Math.floor((m.at.getTime() - start) / (7 * DAY_MS));
      if (i >= 0 && i < WEEKS) out[i]!.calls++;
    }
    return out;
  }, [messages]);

  // Each Source's Leads in the period (by the Source of their latest call), and how many leak.
  const bySource = useMemo(() => {
    const map = new Map<string, { leads: number; leak: number }>();
    for (const l of recent) {
      const name = sourceOf(l.last);
      const row = map.get(name) ?? { leads: 0, leak: 0 };
      row.leads++;
      if (contactOf(l) === "not-reached") row.leak++;
      map.set(name, row);
    }
    return [...map.entries()].sort((a, b) => b[1].leads - a[1].leads);
  }, [recent, sourceOf]);

  const imported = messages.filter((m) => origin(m) === "imported");
  const live = messages.length - imported.length;

  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      <section className="bg-zinc-900 px-4 pb-8 pt-6 text-white md:px-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
          Last 30 days · did the people who called get reached?
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Leads"
            value={recent.length}
            note={`${newLeads} new, the rest called before`}
          />
          <Tile label="Reached" value={reached} note={`${pct(reached)}% of Leads`} />
          <Tile
            label="Missed, then reached"
            value={counts.recovered}
            note="a missed call, then an answered one"
          />
          <Tile
            label="Not reached yet"
            value={counts["not-reached"]}
            note={`${pct(counts["not-reached"])}% · latest call missed`}
            alert={counts["not-reached"] > 0}
          />
        </div>
        {/* The funnel as one bar: every Lead of the period, by contact state. */}
        <div className="mt-5">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-zinc-800">
            {ORDER.filter((c) => counts[c] > 0).map((c) => (
              <span
                key={c}
                title={`${CONTACT_LABEL[c]}: ${counts[c]}`}
                className={BAR[c]}
                style={{ width: `${pct(counts[c])}%` }}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-300">
            {ORDER.filter((c) => counts[c] > 0).map((c) => (
              <li key={c} className="inline-flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", BAR[c])} aria-hidden />
                {CONTACT_LABEL[c]} <span className="tabular-nums text-zinc-400">{counts[c]}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-3 text-xs text-zinc-400">
          Reached means an answered call through CallSling. A call back from the Client's own phone
          isn't seen, so "Not reached yet" may include people the Client did call.
        </p>
      </section>

      <div className="space-y-6 bg-zinc-100 px-4 py-6 md:px-8">
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Panel title="Calls per week" note={`Last ${WEEKS} weeks`}>
            <WeekBars weeks={weeks} />
          </Panel>
          <Panel title="Leads by Source" note="Last 30 days · not reached in red">
            <ul className="space-y-3">
              {bySource.map(([name, row]) => (
                <li key={name}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{name}</span>
                    <span className="tabular-nums text-zinc-600">
                      {row.leads}
                      {row.leak > 0 && (
                        <span className="text-rose-700"> · {row.leak} not reached</span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded-full bg-zinc-100">
                    <span
                      className="bg-sky-600"
                      style={{
                        width: `${((row.leads - row.leak) / bySource[0]![1].leads) * 100}%`,
                      }}
                    />
                    {row.leak > 0 && (
                      <span
                        className="bg-rose-500"
                        style={{ width: `${(row.leak / bySource[0]![1].leads) * 100}%` }}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <section className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
              <h2 className="font-semibold tracking-tight">Leads, last 30 days</h2>
              <div className="flex rounded-lg bg-zinc-200 p-0.5 text-sm">
                {[false, true].map((leak) => (
                  <button
                    key={String(leak)}
                    type="button"
                    onClick={() => setOnlyLeak(leak)}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium",
                      onlyLeak === leak ? "bg-white shadow" : "text-zinc-600",
                    )}
                  >
                    {leak
                      ? `Not reached yet ${counts["not-reached"]}`
                      : `Everyone ${recent.length}`}
                  </button>
                ))}
              </div>
            </header>
            <ul className="divide-y divide-zinc-100">
              {shown.map((lead) => (
                <LeadRow
                  key={lead.key}
                  lead={lead}
                  open={lead.key === openKey}
                  onOpen={() => setOpenKey(lead.key)}
                />
              ))}
              {shown.length === 0 && (
                <li className="p-8 text-center text-sm text-zinc-500">Nobody here.</li>
              )}
            </ul>
          </section>
          {open && <Timeline lead={open} sourceOf={sourceOf} />}
        </div>

        <Panel title="Where this comes from" note="Which stretch of the history is which">
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{imported.length}</span> calls imported
              from {IMPORT_FILE}
            </p>
            <p className="flex items-center gap-2">
              <Radio className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{live}</span> came in live from CallSling's
              webhook
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function LeadRow({ lead, open, onOpen }: { lead: Lead; open: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full items-center gap-3 border-l-4 px-5 py-3 text-left text-sm",
          open ? "border-l-sky-600 bg-sky-50" : "border-l-transparent hover:bg-zinc-50",
        )}
      >
        <span className="w-32 shrink-0 font-semibold tabular-nums">{phone(lead.number)}</span>
        <ContactChip contact={contactOf(lead)} />
        <span className="ml-auto text-xs tabular-nums text-zinc-500">
          {lead.messages.length} {lead.messages.length === 1 ? "call" : "calls"} · {when(lead.last)}
        </span>
      </button>
    </li>
  );
}
