// A Client's view laid out as variant F of the #39 prototype (#51): the headline band on dark, the
// analytics, the list of Leads beside the open Lead, and where the calls come from at the bottom.
// Everything shown is worked out in `clientLeads`; this file only lays it out. Read-only: nothing
// here calls, texts or changes anyone (#39), so a text has no reply action (#70).
import {
  BriefcaseBusiness,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  MessageSquareText,
  PhoneMissed,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { CallRecording } from "@/components/call-recording";
import { TextBody, VersionList } from "@/components/message-list";
import {
  kindOf,
  periodOf,
  type CallKind,
  type ClientLeads,
  type Lead,
  type LeadState,
  type Period,
} from "@/lib/leads";
import {
  formatCentral,
  formatDuration,
  formatPhone,
  statusLabel,
  type Message,
} from "@/lib/messages";
import { cn } from "@/lib/utils";

export type LeadsTab = "new" | "follow-ups";

const STATE_LABEL: Record<LeadState, string> = {
  reached: "Reached",
  "follow-up": "Follow-up",
  "never-reached": "Never reached",
};
const STATE_BAR: Record<LeadState, string> = {
  reached: "bg-emerald-500",
  "follow-up": "bg-sky-400",
  "never-reached": "bg-rose-500",
};
const ORDER: LeadState[] = ["reached", "follow-up", "never-reached"];

export function ClientLeadsView({
  view,
  sourceOf,
  source,
  tab,
  open,
  openChosen,
  onSource,
  onTab,
  onOpen,
  onClose,
  onPeriod,
  emptyNote,
  footer,
}: {
  view: ClientLeads;
  sourceOf: (message: Message) => string;
  source: string | undefined;
  tab: LeadsTab | undefined;
  // The Lead beside the list: the one in the address, or else the latest one.
  open: Lead | undefined;
  // Whether `open` was picked. On a phone only a picked Lead shows, over the list.
  openChosen: boolean;
  onSource: (source: string | undefined) => void;
  onTab: (tab: LeadsTab | undefined) => void;
  onOpen: (lead: Lead) => void;
  onClose: () => void;
  // A range picked, or undefined for the last 30 days again; the page keeps it in the address.
  onPeriod: (period: Period | undefined) => void;
  // Under a list with nobody in the period: where this Client's calls are.
  emptyNote?: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      <HeadlineBand view={view} source={source} onPeriod={onPeriod} />
      <div className="space-y-6 bg-zinc-100 px-4 py-6 md:px-8">
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Panel
            title="Calls per week"
            note={
              view.period.custom
                ? `${view.weeks.length} weeks to ${view.weeks.at(-1)!.label}`
                : "Last 26 weeks"
            }
          >
            <WeekBars weeks={view.weeks} custom={view.period.custom} />
          </Panel>
          <Panel title="People by Source" note={view.period.label}>
            <SourcePicker view={view} source={source} onSource={onSource} />
          </Panel>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <LeadList
            view={view}
            tab={tab}
            openKey={open?.key}
            onTab={onTab}
            onOpen={onOpen}
            emptyNote={emptyNote}
          />
          {open && (
            <div className={cn(!openChosen && "hidden lg:block")}>
              {/* Keyed, so a Lead opens with every call shown whatever the last one had. */}
              <LeadPanel key={open.key} lead={open} sourceOf={sourceOf} onClose={onClose} />
            </div>
          )}
        </div>

        {footer}
      </div>
    </div>
  );
}

function HeadlineBand({
  view,
  source,
  onPeriod,
}: {
  view: ClientLeads;
  source: string | undefined;
  onPeriod: (period: Period | undefined) => void;
}) {
  const { headline } = view;
  const pct = (n: number) => (headline.people ? Math.round((n / headline.people) * 100) : 0);
  const counts: Record<LeadState, number> = {
    reached: headline.reached,
    "follow-up": headline.followUps,
    "never-reached": headline.neverReached,
  };
  return (
    <section
      aria-label={view.period.label}
      className="bg-zinc-900 px-4 pb-7 pt-6 text-white md:px-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
          {view.period.label}
          {source ? ` · ${source}` : ""} · did the people who called or texted get reached?
        </p>
        <PeriodPicker period={view.period} onPeriod={onPeriod} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="People who called or texted"
          value={headline.people}
          note={`${headline.new} of them new`}
        />
        <Tile label="Reached" value={headline.reached} note="answered, some after a missed call" />
        <Tile label="Follow-ups" value={headline.followUps} note="reached before, in touch again" />
        <Tile
          label="Never reached"
          value={headline.neverReached}
          note={`${pct(headline.neverReached)}% · not one answered call`}
          alert={headline.neverReached > 0}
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
        Reached means an answered call through CallSling. A call or text back from the Client's own
        phone isn't seen.
      </p>
    </section>
  );
}

function Tile({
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
      role="group"
      aria-label={label}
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
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm"
    >
      <header className="flex items-baseline justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {note && <span className="text-xs text-zinc-500">{note}</span>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

// Two Central days, from and to, each changing the range at once; the last 30 days' own days
// show until one is picked.
function PeriodPicker({
  period,
  onPeriod,
}: {
  period: ClientLeads["period"];
  onPeriod: (period: Period | undefined) => void;
}) {
  const pick = (change: Partial<Period>) => {
    // Only a range the address would take: the same check, so the two can't disagree.
    const next = periodOf(change.from ?? period.from, change.to ?? period.to);
    if (next) onPeriod(next);
  };
  const input =
    "rounded-md bg-zinc-800 px-2 py-1 text-sm tabular-nums text-white ring-1 ring-inset ring-zinc-700 [color-scheme:dark]";
  return (
    <div role="group" aria-label="Dates" className="flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-1.5 text-zinc-400">
        From
        <input
          type="date"
          value={period.from}
          max={period.to}
          onChange={(e) => pick({ from: e.target.value })}
          className={input}
        />
      </label>
      <label className="flex items-center gap-1.5 text-zinc-400">
        To
        <input
          type="date"
          value={period.to}
          min={period.from}
          onChange={(e) => pick({ to: e.target.value })}
          className={input}
        />
      </label>
      {period.custom && (
        <button
          type="button"
          onClick={() => onPeriod(undefined)}
          className="rounded-md px-2 py-1 text-sm font-medium text-zinc-200 underline underline-offset-2 hover:text-white"
        >
          Last 30 days
        </button>
      )}
    </div>
  );
}

export function WeekBars({ weeks, custom }: { weeks: ClientLeads["weeks"]; custom: boolean }) {
  // The week pointed at, by its label: the weeks change under it when the range does, and a week
  // the new list lacks falls back to the last (review 2 of #239, F6).
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.calls));
  const pointed = weeks.findIndex((w) => w.label === hover);
  const shown = pointed >= 0 ? pointed : weeks.length - 1;
  return (
    <div>
      <p className="h-5 text-sm">
        <span className="font-semibold tabular-nums">{weeks[shown]!.calls}</span>{" "}
        <span className="text-zinc-500">calls, week of {weeks[shown]!.label}</span>
      </p>
      <div className="mt-3 flex h-40 items-end gap-0.5 border-b border-zinc-300">
        {weeks.map((w, i) => (
          <button
            key={w.label}
            type="button"
            aria-label={`Week of ${w.label}: ${w.calls} calls`}
            onMouseEnter={() => setHover(w.label)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(w.label)}
            onBlur={() => setHover(null)}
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
        <span>{weeks[0]!.label}</span>
        <span>{custom ? weeks.at(-1)!.label : "This week"}</span>
      </div>
    </div>
  );
}

// Each Source is a toggle that narrows the page to its people (#32's filter, now here), kept in
// the address by the page. Toggle buttons, not links, as the Source chips were.
function SourcePicker({
  view,
  source,
  onSource,
}: {
  view: ClientLeads;
  source: string | undefined;
  onSource: (source: string | undefined) => void;
}) {
  if (view.bySource.length === 0) return <p className="text-sm text-zinc-500">Nobody yet.</p>;
  const all = view.bySource.reduce((n, s) => n + s.people, 0);
  const option = (name: string | undefined, label: string, people: number, never?: number) => (
    <li key={name ?? ""}>
      <button
        type="button"
        aria-pressed={source === name}
        onClick={() => onSource(name)}
        className={cn(
          "w-full rounded-lg px-3 py-2 text-left text-sm",
          source === name ? "bg-zinc-900 text-white" : "hover:bg-zinc-100",
        )}
      >
        <span className="flex justify-between gap-2">
          <span className="truncate font-medium">{label}</span>
          <span className="shrink-0 tabular-nums">
            {people} {people === 1 ? "person" : "people"}
          </span>
        </span>
        {never !== undefined && (
          <span
            className={cn(
              "block text-xs",
              source === name ? "text-zinc-300" : never ? "text-rose-700" : "text-zinc-500",
            )}
          >
            {never ? `${never} never reached` : "everyone reached"}
          </span>
        )}
      </button>
    </li>
  );
  return (
    <ul role="group" aria-label="Sources" className="space-y-1">
      {option(undefined, "All Sources", all)}
      {view.bySource.map((s) => option(s.source, s.source, s.people, s.neverReached))}
    </ul>
  );
}

function LeadList({
  view,
  tab,
  openKey,
  onTab,
  onOpen,
  emptyNote,
}: {
  view: ClientLeads;
  tab: LeadsTab | undefined;
  openKey: string | undefined;
  onTab: (tab: LeadsTab | undefined) => void;
  onOpen: (lead: Lead) => void;
  emptyNote: ReactNode;
}) {
  const keep = (lead: Lead) =>
    tab === "new" ? lead.isNew : tab === "follow-ups" ? lead.state === "follow-up" : true;
  const days = view.days
    .map((day) => ({ ...day, leads: day.leads.filter(keep) }))
    .filter((day) => day.leads.length > 0);
  const tabButton = (key: LeadsTab | undefined, label: string, count: number) => (
    <button
      key={key ?? "all"}
      type="button"
      role="tab"
      aria-selected={tab === key}
      onClick={() => onTab(key)}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium",
        tab === key ? "bg-white shadow" : "text-zinc-600 hover:text-zinc-900",
      )}
    >
      {label} <span className="tabular-nums opacity-60">{count}</span>
    </button>
  );
  return (
    <section
      aria-label="Leads"
      className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
        <h2 className="font-semibold tracking-tight">{view.period.label}, latest first</h2>
        <div role="tablist" className="flex rounded-lg bg-zinc-200 p-0.5">
          {tabButton(undefined, "All leads", view.headline.people)}
          {tabButton("new", "New leads", view.headline.new)}
          {tabButton("follow-ups", "Follow-ups", view.headline.followUps)}
        </div>
      </header>
      {days.map((day) => (
        <div key={day.label}>
          <h3 className="border-y border-zinc-200 bg-zinc-100 px-5 py-1.5 text-xs font-semibold text-zinc-700">
            {day.label} <span className="font-normal text-zinc-500">· {day.leads.length}</span>
          </h3>
          <ul className="divide-y divide-zinc-100">
            {day.leads.map((lead) => (
              <LeadRow
                key={lead.key}
                lead={lead}
                open={lead.key === openKey}
                onOpen={() => onOpen(lead)}
              />
            ))}
          </ul>
        </div>
      ))}
      {days.length === 0 && (
        <div className="p-8 text-center text-sm text-zinc-500">
          <p>
            {view.headline.people === 0 ? `Nobody called ${view.period.inWords}.` : "Nobody here."}
          </p>
          {view.headline.people === 0 && emptyNote && <div className="mt-2">{emptyNote}</div>}
        </div>
      )}
    </section>
  );
}

function StateChip({ state }: { state: LeadState }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        state === "reached" && "bg-emerald-100 text-emerald-900",
        state === "follow-up" && "bg-sky-100 text-sky-900",
        state === "never-reached" && "bg-rose-600 text-white",
      )}
    >
      {STATE_LABEL[state]}
    </span>
  );
}

const TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
});

function LeadRow({ lead, open, onOpen }: { lead: Lead; open: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={open || undefined}
        className={cn(
          "w-full border-l-4 px-5 py-3 text-left",
          open
            ? "border-l-sky-600 bg-sky-50"
            : lead.state === "never-reached"
              ? "border-l-rose-500 hover:bg-zinc-50"
              : "border-l-transparent hover:bg-zinc-50",
        )}
      >
        <span className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-xs tabular-nums text-zinc-500">
            {TIME.format(lead.latest.at)}
          </span>
          <span className="font-semibold tabular-nums">{formatPhone(lead.callerNumber)}</span>
          <StateChip state={lead.state} />
          <span className="ml-auto truncate text-xs text-zinc-500">{lead.source}</span>
        </span>
        <span className="mt-1 block text-sm text-zinc-700 sm:pl-[4.75rem]">{lead.sentence}</span>
      </button>
    </li>
  );
}

// On a phone it covers the list, with a close button; on a wide screen it sits beside it.
function LeadPanel({
  lead,
  sourceOf,
  onClose,
}: {
  lead: Lead;
  sourceOf: (message: Message) => string;
  onClose: () => void;
}) {
  // Every call and text shown by default (#39).
  const [all, setAll] = useState(true);
  return (
    <section
      aria-label="Lead"
      className="fixed inset-0 z-20 overflow-y-auto bg-white lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:max-h-[calc(100vh-10rem)] lg:rounded-xl lg:shadow"
    >
      <header className="bg-sky-700 px-5 py-4 text-white">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs uppercase tracking-wide text-sky-200">Lead</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-sky-100 hover:bg-sky-600 lg:hidden"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold tabular-nums">{formatPhone(lead.callerNumber)}</h2>
          <StateChip state={lead.state} />
        </div>
        <p className="mt-1 text-sm text-sky-100">{lead.sentence}</p>
      </header>

      <div className="space-y-3 p-5">
        <Slot icon={<BriefcaseBusiness className="size-4" />} title="Outcome: not known yet">
          Whether this Lead became a Job, read from the Client's Jobs CRM in a later effort.
        </Slot>
        <Slot icon={<MessageSquareText className="size-4" />} title="From the calls: not yet">
          Name, address and what they asked for, read from the call transcripts, each labelled with
          the call it came from. A separate effort.
        </Slot>

        <button
          type="button"
          onClick={() => setAll(!all)}
          aria-expanded={all}
          className="inline-flex items-center gap-1 text-sm font-medium text-sky-700"
        >
          <ChevronDown className={cn("size-4 transition", all && "rotate-180")} aria-hidden />
          {all ? "Hide" : "Show"} {everyMessage(lead.messages)}
        </button>
        {all && (
          <ul className="space-y-2">
            {lead.messages.map((message) =>
              message.channel === "text" ? (
                <TextCard key={message.key} text={message} source={sourceOf(message)} />
              ) : (
                <CallCard key={message.key} call={message} source={sourceOf(message)} />
              ),
            )}
          </ul>
        )}
      </div>
    </section>
  );
}

// "the call", "both texts", "the call and the text", "all 3 calls", "all 2 calls and 1 text".
function everyMessage(messages: Message[]): string {
  const calls = messages.filter((m) => m.channel === "call").length;
  const texts = messages.length - calls;
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  if (messages.length === 1) return calls ? "the call" : "the text";
  if (messages.length === 2)
    return calls === 1 ? "the call and the text" : calls ? "both calls" : "both texts";
  if (!texts) return `all ${n(calls, "call")}`;
  if (!calls) return `all ${n(texts, "text")}`;
  return `all ${n(calls, "call")} and ${n(texts, "text")}`;
}

// A text as received, with what it said.
function TextCard({ text, source }: { text: Message; source: string }) {
  return (
    <li className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-xs font-medium text-violet-800">
          <MessageSquareText className="size-3.5" aria-hidden />
          Text
        </span>
        <span className="ml-auto text-xs tabular-nums text-zinc-500">
          {formatCentral(text.at)} · {source}
        </span>
      </div>
      <TextBody body={text.body} className="mt-2" />
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500">
          Everything CallSling sent
        </summary>
        <VersionList message={text} />
      </details>
    </li>
  );
}

function CallCard({ call, source }: { call: Message; source: string }) {
  const kind = kindOf(call);
  return (
    <li className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <KindPill message={call} />
        {/* A stored 0 shows as 0:00; only a missing length shows nothing. */}
        {call.durationSec !== null && (
          <span className="tabular-nums text-zinc-600">{formatDuration(call.durationSec)}</span>
        )}
        {call.direction?.toLowerCase() === "outbound" && (
          <span className="text-xs text-zinc-500">Outbound</span>
        )}
        <span className="ml-auto text-xs tabular-nums text-zinc-500">
          {formatCentral(call.at)} · {source}
        </span>
      </div>
      {kind === "answered" && <CallRecording call={call} />}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-medium text-zinc-500">
          Everything CallSling sent
        </summary>
        <VersionList message={call} />
      </details>
    </li>
  );
}

// CallSling's status read as answered, missed or unknown, with its own word beside it when that
// says more.
const KIND: Record<CallKind, { label: string; icon: typeof CircleCheck; tone: string }> = {
  answered: { label: "Answered", icon: CircleCheck, tone: "bg-emerald-50 text-emerald-800" },
  missed: { label: "Missed", icon: PhoneMissed, tone: "bg-rose-50 text-rose-800" },
  unknown: { label: "Status unknown", icon: CircleHelp, tone: "bg-zinc-100 text-zinc-600" },
};

function KindPill({ message }: { message: Message }) {
  const kind = kindOf(message);
  const { label, icon: Icon, tone } = KIND[kind];
  const word = statusLabel(message.status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        tone,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
      {word && word.toLowerCase() !== kind && (
        <span className="font-normal opacity-70">({word})</span>
      )}
    </span>
  );
}

function Slot({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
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
