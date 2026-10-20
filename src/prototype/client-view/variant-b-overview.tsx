// PROTOTYPE, throwaway. Variant B, Overview: the Client view opens on how the Client is doing, for
// the analysis #26 gave this view. A dark band of headline numbers for the last 30 days, then
// calls per week and calls by Source, then two short lists (missed and not called back; latest),
// each linking to the full list. (#39, 2026-10-20: "Last call missed", not "not called back": a
// call the Client returns from its own phone never reaches CallSling.) Imported calls aren't marked per row: a "Where this comes from"
// strip shows which stretch of the history is imported and which is live.
import { ArrowRight, FileSpreadsheet, Radio } from "lucide-react";
import { useMemo, useState } from "react";
import type { Message } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { IMPORT_FILE } from "@/prototype/callsling-import/fake-imports";
import {
  DAY_MS,
  NOW,
  StatusPill,
  kindOf,
  leadsOf,
  origin,
  phone,
  when,
  type ViewProps,
} from "./shared";

const WEEKS = 26;

// The dark band of headline numbers, shared with D (C's Leads under it).
export function HeadlineBand({ messages, sourceOf }: ViewProps) {
  const leads = useMemo(() => leadsOf(messages, sourceOf), [messages, sourceOf]);
  const since = NOW.getTime() - 30 * DAY_MS;
  const before = since - 30 * DAY_MS;
  const recent = messages.filter((m) => m.at.getTime() >= since);
  const previous = messages.filter((m) => m.at.getTime() >= before && m.at.getTime() < since);
  const newLeads = leads.filter((l) => l.first.at.getTime() >= since).length;
  const missed = recent.filter((m) => kindOf(m) === "missed").length;
  const lastMissed = leads.filter((l) => kindOf(l.last) === "missed").length;
  return (
    <section className="bg-zinc-900 px-4 pb-8 pt-6 text-white md:px-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Last 30 days</p>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Messages"
          value={recent.length}
          note={change(recent.length, previous.length)}
        />
        <Tile label="New Leads" value={newLeads} note="first call from that number" />
        <Tile
          label="Missed"
          value={missed}
          note={recent.length ? `${Math.round((missed / recent.length) * 100)}% of calls` : ""}
        />
        <Tile
          label="Last call missed"
          value={lastMissed}
          note="Leads whose latest call was missed, all time"
          alert={lastMissed > 0}
        />
      </div>
    </section>
  );
}

export function VariantB({ messages, sourceOf, clientId }: ViewProps) {
  const leads = useMemo(() => leadsOf(messages, sourceOf), [messages, sourceOf]);
  const since = NOW.getTime() - 30 * DAY_MS;
  const recent = messages.filter((m) => m.at.getTime() >= since);
  const lastMissed = leads.filter((l) => kindOf(l.last) === "missed");

  const weeks = useMemo(() => {
    const start = NOW.getTime() - WEEKS * 7 * DAY_MS;
    const counts = Array.from({ length: WEEKS }, (_, i) => ({
      from: new Date(start + i * 7 * DAY_MS),
      calls: 0,
    }));
    for (const m of messages) {
      const i = Math.floor((m.at.getTime() - start) / (7 * DAY_MS));
      if (i >= 0 && i < WEEKS) counts[i]!.calls++;
    }
    return counts;
  }, [messages]);

  const bySource = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of recent) counts.set(sourceOf(m), (counts.get(sourceOf(m)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [recent, sourceOf]);

  const imported = messages.filter((m) => origin(m) === "imported");
  const live = messages.filter((m) => origin(m) === "live");

  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      <HeadlineBand clientId={clientId} messages={messages} sourceOf={sourceOf} />

      <div className="space-y-6 bg-zinc-100 px-4 py-6 md:px-8">
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Panel title="Calls per week" note={`Last ${WEEKS} weeks`}>
            <WeekBars weeks={weeks} />
          </Panel>
          <Panel title="By Source" note="Last 30 days">
            {bySource.length === 0 ? (
              <p className="text-sm text-zinc-500">No calls in the last 30 days.</p>
            ) : (
              <ul className="space-y-3">
                {bySource.map(([name, count]) => (
                  <li key={name}>
                    <div className="flex justify-between text-sm">
                      <span className="truncate">{name}</span>
                      <span className="tabular-nums text-zinc-600">{count}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-zinc-100">
                      <div
                        className="h-2 rounded-full bg-sky-600"
                        style={{ width: `${(count / bySource[0]![1]) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Last call missed" note="Newest first" tone="alert">
            <ShortList messages={lastMissed.map((l) => l.last)} sourceOf={sourceOf} />
          </Panel>
          <Panel title="Latest Messages" note="Newest first">
            <ShortList messages={messages.slice(0, 6)} sourceOf={sourceOf} />
          </Panel>
        </div>

        <Panel title="Where this comes from" note="Which stretch of the history is which">
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{imported.length}</span> calls imported
              from {IMPORT_FILE}
              {imported.length > 0 && (
                <span className="text-zinc-500">
                  ({when(imported.at(-1)!).split(",")[0]} to {when(imported[0]!).split(",")[0]})
                </span>
              )}
            </p>
            <p className="flex items-center gap-2">
              <Radio className="size-4 text-zinc-500" aria-hidden />
              <span className="font-medium tabular-nums">{live.length}</span> came in live from
              CallSling's webhook
            </p>
            <p className="text-xs text-zinc-500">
              Imported calls are replaced by the API's own copies once CallSling's key works.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function change(now: number, before: number): string {
  if (before === 0) return now ? "none the 30 days before" : "";
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}% on the 30 days before`;
}

export function Tile({
  label,
  value,
  note,
  alert,
}: {
  label: string;
  value: number;
  note: string;
  alert?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl p-4",
        alert ? "bg-rose-600" : "bg-zinc-800 ring-1 ring-inset ring-zinc-700",
      )}
    >
      <p className={cn("text-sm", alert ? "text-rose-100" : "text-zinc-400")}>{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      <p className={cn("mt-1 text-xs", alert ? "text-rose-100" : "text-zinc-400")}>{note}</p>
    </div>
  );
}

export function Panel({
  title,
  note,
  tone,
  children,
}: {
  title: string;
  note: string;
  tone?: "alert";
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm">
      <header
        className={cn(
          "flex items-baseline justify-between border-b px-5 py-3",
          tone === "alert" ? "border-rose-200 bg-rose-50" : "border-zinc-200 bg-zinc-50",
        )}
      >
        <h2 className="font-semibold tracking-tight">{title}</h2>
        <span className="text-xs text-zinc-500">{note}</span>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

const WEEK = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

export function WeekBars({ weeks }: { weeks: { from: Date; calls: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.calls));
  const shown = hover ?? weeks.length - 1;
  return (
    <div>
      <p className="h-5 text-sm">
        <span className="font-semibold tabular-nums">{weeks[shown]!.calls}</span>{" "}
        <span className="text-zinc-500">calls, week of {WEEK.format(weeks[shown]!.from)}</span>
      </p>
      <div className="mt-3 flex h-40 items-end gap-0.5 border-b border-zinc-300">
        {weeks.map((w, i) => (
          <button
            key={w.from.toISOString()}
            type="button"
            aria-label={`Week of ${WEEK.format(w.from)}: ${w.calls} calls`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            className="flex h-full flex-1 items-end"
          >
            <span
              className={cn("w-full rounded-t", i === shown ? "bg-sky-700" : "bg-sky-500")}
              style={{ height: `${Math.max(2, (w.calls / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-zinc-500">
        <span>{WEEK.format(weeks[0]!.from)}</span>
        <span>This week</span>
      </div>
    </div>
  );
}

function ShortList({
  messages,
  sourceOf,
}: {
  messages: Message[];
  sourceOf: (m: Message) => string;
}) {
  if (messages.length === 0) return <p className="text-sm text-zinc-500">None.</p>;
  return (
    <div>
      <ul className="divide-y divide-zinc-100">
        {messages.slice(0, 6).map((m) => (
          <li key={m.key} className="flex items-center gap-3 py-2 text-sm">
            <span className="w-32 shrink-0 font-medium tabular-nums">{phone(m.callerNumber)}</span>
            <span className="min-w-0 flex-1 truncate text-zinc-600">{sourceOf(m)}</span>
            <StatusPill message={m} />
            <span className="w-28 shrink-0 text-right text-xs tabular-nums text-zinc-500">
              {when(m)}
            </span>
          </li>
        ))}
      </ul>
      {messages.length > 6 && (
        <p className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-sky-700">
          All {messages.length} <ArrowRight className="size-3.5" aria-hidden />
        </p>
      )}
    </div>
  );
}
