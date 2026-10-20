// PROTOTYPE, throwaway. Variant F, E made readable (#39, Stefan, 2026-10-20). Changes from E:
//  - States: Never reached (the leak: no answered call ever), Follow-up (reached before and
//    calling again, whatever happened this time), Reached (answered, maybe after missed calls).
//    E's "Not reached yet" wrongly counted someone reached before whose latest call was missed.
//  - The Leads list is a contact list: latest touch first, answered or not, under a heading per
//    day, each row a plain sentence. Tabs: Contact list, New leads, Follow-ups. Never reached is a
//    red mark on the row, not a tab.
//  - The Lead panel opens on a summary, the outcome, and an empty slot for what the call
//    transcripts will say (a separate pass). The latest call plays inline with seek (sample audio);
//    the full history folds behind "Show all calls".
// 30 days stays the period; a custom range is deferred (Stefan).
import {
  BriefcaseBusiness,
  ChevronDown,
  FileSpreadsheet,
  MessageSquareText,
  Radio,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { Message } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { IMPORT_FILE } from "@/prototype/callsling-import/fake-imports";
import { RecordingPlayer } from "./audio-player";
import {
  DAY_MS,
  NOW,
  StatusPill,
  dayOf,
  kindOf,
  leadsOf,
  length,
  origin,
  phone,
  when,
  type Lead,
  type ViewProps,
} from "./shared";
import { Panel, Tile, WeekBars } from "./variant-b-overview";

type State = "never" | "follow-up" | "reached";

const STATE_LABEL: Record<State, string> = {
  never: "Never reached",
  "follow-up": "Follow-up",
  reached: "Reached",
};
const STATE_BAR: Record<State, string> = {
  reached: "bg-emerald-500",
  "follow-up": "bg-sky-400",
  never: "bg-rose-500",
};
const ORDER: State[] = ["reached", "follow-up", "never"];

// Never reached: no answered call ever. Follow-up: an answered call before the latest one.
function stateOf(lead: Lead): State {
  const answered = lead.messages.filter((m) => kindOf(m) === "answered");
  if (answered.length === 0) return "never";
  return answered.some((m) => m.at.getTime() < lead.last.at.getTime()) ? "follow-up" : "reached";
}

// The row's sentence: what happened, in words, so the list reads without clicking.
function sentence(lead: Lead): string {
  const n = lead.messages.length;
  const missed = lead.messages.filter((m) => kindOf(m) === "missed").length;
  const answered = lead.messages.filter((m) => kindOf(m) === "answered");
  const parts = [
    n === 1 ? "Called once" : `Called ${n} times since ${when(lead.first).split(",")[0]}`,
  ];
  if (n > 1 || missed) {
    const bits = [];
    if (missed) bits.push(`missed ${missed === 1 ? "once" : `${missed} times`}`);
    if (answered.length)
      bits.push(`answered ${answered.length === 1 ? "once" : `${answered.length} times`}`);
    if (bits.length) parts.push(bits.join(", "));
  }
  const lastAnswer = answered[0];
  parts.push(
    lastAnswer
      ? `last talked ${when(lastAnswer).split(",")[0]}${length(lastAnswer) ? ` for ${length(lastAnswer)}` : ""}`
      : "never answered",
  );
  return parts.join(" · ");
}

type Tab = "all" | "new" | "follow-up";

export function VariantF({ messages, sourceOf }: ViewProps) {
  const since = NOW.getTime() - 30 * DAY_MS;
  const leads = useMemo(() => leadsOf(messages, sourceOf), [messages, sourceOf]);
  const recent = leads.filter((l) => l.last.at.getTime() >= since);
  const isNew = (l: Lead) => l.first.at.getTime() >= since;
  const counts = Object.fromEntries(
    ORDER.map((s) => [s, recent.filter((l) => stateOf(l) === s).length]),
  ) as Record<State, number>;
  const pct = (n: number) => (recent.length ? Math.round((n / recent.length) * 100) : 0);

  const [tab, setTab] = useState<Tab>("all");
  const shown = recent.filter(
    (l) =>
      tab === "all" ||
      (tab === "new" && isNew(l)) ||
      (tab === "follow-up" && stateOf(l) === "follow-up"),
  );
  const days: [string, Lead[]][] = [];
  for (const lead of shown) {
    const day = dayOf(lead.last.at);
    if (days.at(-1)?.[0] === day) days.at(-1)![1].push(lead);
    else days.push([day, [lead]]);
  }
  const [openKey, setOpenKey] = useState<string | null>(recent[0]?.key ?? null);
  const open = leads.find((l) => l.key === openKey) ?? null;

  const weeks = useMemo(() => {
    const start = NOW.getTime() - 26 * 7 * DAY_MS;
    const out = Array.from({ length: 26 }, (_, i) => ({
      from: new Date(start + i * 7 * DAY_MS),
      calls: 0,
    }));
    for (const m of messages) {
      const i = Math.floor((m.at.getTime() - start) / (7 * DAY_MS));
      if (i >= 0 && i < 26) out[i]!.calls++;
    }
    return out;
  }, [messages]);

  const bySource = useMemo(() => {
    const map = new Map<string, { leads: number; never: number }>();
    for (const l of recent) {
      const row = map.get(sourceOf(l.last)) ?? { leads: 0, never: 0 };
      row.leads++;
      if (stateOf(l) === "never") row.never++;
      map.set(sourceOf(l.last), row);
    }
    return [...map.entries()].sort((a, b) => b[1].leads - a[1].leads);
  }, [recent, sourceOf]);

  const imported = messages.filter((m) => origin(m) === "imported").length;

  const tabButton = (key: Tab, label: string, count: number) => (
    <button
      key={key}
      type="button"
      onClick={() => setTab(key)}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium",
        tab === key ? "bg-white shadow" : "text-zinc-600 hover:text-zinc-900",
      )}
    >
      {label} <span className="tabular-nums opacity-60">{count}</span>
    </button>
  );

  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      <section className="bg-zinc-900 px-4 pb-7 pt-6 text-white md:px-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
          Last 30 days · did the people who called get reached?
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="People who called"
            value={recent.length}
            note={`${recent.filter(isNew).length} of them new`}
          />
          <Tile label="Reached" value={counts.reached} note="answered, some after a missed call" />
          <Tile
            label="Follow-ups"
            value={counts["follow-up"]}
            note="reached before, calling again"
          />
          <Tile
            label="Never reached"
            value={counts.never}
            note={`${pct(counts.never)}% · not one answered call`}
            alert={counts.never > 0}
          />
        </div>
        <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-zinc-800">
          {ORDER.filter((s) => counts[s] > 0).map((s) => (
            <span
              key={s}
              title={`${STATE_LABEL[s]}: ${counts[s]}`}
              className={STATE_BAR[s]}
              style={{ width: `${pct(counts[s])}%` }}
            />
          ))}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-300">
          {ORDER.map((s) => (
            <li key={s} className="inline-flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", STATE_BAR[s])} aria-hidden />
              {STATE_LABEL[s]} <span className="tabular-nums text-zinc-400">{counts[s]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-zinc-400">
          Reached means an answered call through CallSling. A call back from the Client's own phone
          isn't seen.
        </p>
      </section>

      <div className="space-y-6 bg-zinc-100 px-4 py-6 md:px-8">
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Panel title="Calls per week" note="Last 26 weeks">
            <WeekBars weeks={weeks} />
          </Panel>
          <Panel title="People by Source" note="Last 30 days">
            <ul className="space-y-3">
              {bySource.map(([name, row]) => (
                <li key={name} className="text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium">{name}</span>
                    <span className="tabular-nums">{row.leads} people</span>
                  </div>
                  <p className={cn("text-xs", row.never ? "text-rose-700" : "text-zinc-500")}>
                    {row.never ? `${row.never} never reached` : "everyone reached"}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <section className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
              <h2 className="font-semibold tracking-tight">Last 30 days, latest touch first</h2>
              <div className="flex rounded-lg bg-zinc-200 p-0.5">
                {tabButton("all", "Contact list", recent.length)}
                {tabButton("new", "New leads", recent.filter(isNew).length)}
                {tabButton("follow-up", "Follow-ups", counts["follow-up"])}
              </div>
            </header>
            {days.map(([day, list]) => (
              <div key={day}>
                <h3 className="border-y border-zinc-200 bg-zinc-100 px-5 py-1.5 text-xs font-semibold text-zinc-700">
                  {day} <span className="font-normal text-zinc-500">· {list.length}</span>
                </h3>
                <ul className="divide-y divide-zinc-100">
                  {list.map((lead) => (
                    <ContactRow
                      key={lead.key}
                      lead={lead}
                      source={sourceOf(lead.last)}
                      open={lead.key === openKey}
                      onOpen={() => setOpenKey(lead.key)}
                    />
                  ))}
                </ul>
              </div>
            ))}
            {shown.length === 0 && (
              <p className="p-8 text-center text-sm text-zinc-500">Nobody here.</p>
            )}
          </section>
          {open && <LeadPanel lead={open} sourceOf={sourceOf} />}
        </div>

        <Panel title="Where this comes from" note="Which stretch of the history is which">
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{imported}</span> calls imported from{" "}
              {IMPORT_FILE}
            </p>
            <p className="flex items-center gap-2">
              <Radio className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{messages.length - imported}</span> came in
              live from CallSling's webhook
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function StateChip({ state }: { state: State }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        state === "reached" && "bg-emerald-100 text-emerald-900",
        state === "follow-up" && "bg-sky-100 text-sky-900",
        state === "never" && "bg-rose-600 text-white",
      )}
    >
      {STATE_LABEL[state]}
    </span>
  );
}

function ContactRow({
  lead,
  source,
  open,
  onOpen,
}: {
  lead: Lead;
  source: string;
  open: boolean;
  onOpen: () => void;
}) {
  const state = stateOf(lead);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "w-full border-l-4 px-5 py-3 text-left",
          open
            ? "border-l-sky-600 bg-sky-50"
            : state === "never"
              ? "border-l-rose-500 hover:bg-zinc-50"
              : "border-l-transparent hover:bg-zinc-50",
        )}
      >
        <div className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-xs tabular-nums text-zinc-500">
            {when(lead.last).split(", ").at(-1)}
          </span>
          <span className="font-semibold tabular-nums">{phone(lead.number)}</span>
          <StateChip state={state} />
          <span className="ml-auto truncate text-xs text-zinc-500">{source}</span>
        </div>
        <p className="mt-1 pl-[4.75rem] text-sm text-zinc-700">{sentence(lead)}</p>
      </button>
    </li>
  );
}

function LeadPanel({ lead, sourceOf }: { lead: Lead; sourceOf: (m: Message) => string }) {
  // Open by default (Stefan, 2026-10-20).
  const [all, setAll] = useState(true);
  const latest = lead.last;
  return (
    <section className="sticky top-0 overflow-hidden rounded-xl bg-white shadow">
      <header className="bg-sky-700 px-5 py-4 text-white">
        <p className="text-xs uppercase tracking-wide text-sky-200">Lead</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <p className="text-xl font-semibold tabular-nums">{phone(lead.number)}</p>
          <StateChip state={stateOf(lead)} />
        </div>
        <p className="mt-1 text-sm text-sky-100">{sentence(lead)}</p>
      </header>

      <div className="space-y-3 p-5">
        <Slot icon={<BriefcaseBusiness className="size-4" />} title="Outcome: not known yet">
          Whether this Lead became a Job, read from the Client's Jobs CRM in a later effort.
        </Slot>
        <Slot icon={<MessageSquareText className="size-4" />} title="From the calls: not yet">
          Name, address and what they asked for, read from the call transcripts, each labelled with
          the call it came from. A separate pass.
        </Slot>

        <div className="rounded-lg border border-zinc-200 p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Latest call</span>
            <StatusPill message={latest} />
            <span className="ml-auto text-xs tabular-nums text-zinc-500">
              {when(latest)} · {sourceOf(latest)}
            </span>
          </div>
          <div className="mt-2">
            {latest.durationSec ? (
              <RecordingPlayer seconds={latest.durationSec} />
            ) : (
              <p className="text-xs text-zinc-500">No recording: the call wasn't answered.</p>
            )}
          </div>
        </div>

        {lead.messages.length > 1 && (
          <div>
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="inline-flex items-center gap-1 text-sm font-medium text-sky-700"
            >
              <ChevronDown className={cn("size-4 transition", all && "rotate-180")} aria-hidden />
              {all ? "Hide" : "Show"} all {lead.messages.length} calls
            </button>
            {all && (
              <ul className="mt-2 space-y-2">
                {lead.messages.slice(1).map((m) => (
                  <li
                    key={m.key}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill message={m} />
                      {length(m) && <span className="tabular-nums text-zinc-600">{length(m)}</span>}
                      <span className="ml-auto text-xs tabular-nums text-zinc-500">
                        {when(m)} · {sourceOf(m)}
                      </span>
                    </div>
                    {m.durationSec ? (
                      <div className="mt-2">
                        <RecordingPlayer seconds={m.durationSec} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="text-xs text-zinc-400">Prototype: recordings play made-up sample audio.</p>
      </div>
    </section>
  );
}

function Slot({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-zinc-300 p-3 text-sm">
      <span className="mt-0.5 shrink-0 text-zinc-400">{icon}</span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-xs text-zinc-500">{children}</p>
      </div>
    </div>
  );
}
