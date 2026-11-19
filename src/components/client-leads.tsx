// A Client's Leads view (#51's variant F, reworked by #174): the headline band on dark, the
// analytics, one row per person under the tabs, and the open Lead as a conversation thread. How it
// looks is #174's starting point until its prototype pass settles it. Everything shown is worked
// out in `clientLeads`; this file only lays it out. Read-only: nothing here calls, texts or changes
// anyone (#39), so a text has no reply action (#70).
import {
  BriefcaseBusiness,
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
  LEAD_STATES,
  kindOf,
  leadsInTab,
  periodOf,
  type CallKind,
  type ClientLeads,
  type Lead,
  type LeadState,
  type LeadsTab,
  type Period,
  type Turn,
} from "@/lib/leads";
import {
  formatCentral,
  formatDuration,
  formatPhone,
  statusLabel,
  type Message,
} from "@/lib/messages";
import { cn } from "@/lib/utils";

const STATE_LABEL: Record<LeadState, string> = {
  "never-reached": "Never reached",
  "needs-follow-up": "Needs follow-up",
  reached: "Reached",
};
const STATE_BAR: Record<LeadState, string> = {
  reached: "bg-emerald-500",
  "needs-follow-up": "bg-amber-400",
  "never-reached": "bg-rose-500",
};
// Needs follow-up is only what the app can see (story 27).
const FOLLOW_UP_NOTE = "May have been returned from the Client's own phone.";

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
}: {
  view: ClientLeads;
  sourceOf: (message: Message) => string;
  source: string | undefined;
  tab: LeadsTab;
  // The Lead beside the list: the one in the address, or else the latest one.
  open: Lead | undefined;
  // Whether `open` was picked. On a phone only a picked Lead shows, over the list.
  openChosen: boolean;
  onSource: (source: string | undefined) => void;
  onTab: (tab: LeadsTab) => void;
  onOpen: (lead: Lead) => void;
  onClose: () => void;
  // A range picked, or undefined for the last 30 days again; the page keeps it in the address.
  onPeriod: (period: Period | undefined) => void;
  // Under a list with nobody in the period: where this Client's calls are.
  emptyNote?: ReactNode;
}) {
  return (
    <div className="-mx-4 -my-8 md:-mx-8">
      <HeadlineBand view={view} source={source} onTab={onTab} onPeriod={onPeriod} />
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
              <LeadPanel key={open.key} lead={open} sourceOf={sourceOf} onClose={onClose} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HeadlineBand({
  view,
  source,
  onTab,
  onPeriod,
}: {
  view: ClientLeads;
  source: string | undefined;
  onTab: (tab: LeadsTab) => void;
  onPeriod: (period: Period | undefined) => void;
}) {
  const { headline } = view;
  const pct = (n: number) => (headline.people ? Math.round((n / headline.people) * 100) : 0);
  const counts: Record<LeadState, number> = {
    "never-reached": headline.neverReached,
    "needs-follow-up": headline.needsFollowUp,
    reached: headline.reached,
  };
  // Reached against Never reached (story 42): Needs follow-up is Reached too, so it sits beside it.
  const bar: LeadState[] = ["reached", "needs-follow-up", "never-reached"];
  return (
    <section
      aria-label={view.period.label}
      className="bg-zinc-900 px-4 pb-7 pt-6 text-white md:px-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
          {view.period.label}
          {source ? ` · ${source}` : ""} · who reached out, and whose move is it?
        </p>
        <PeriodPicker period={view.period} onPeriod={onPeriod} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile
          label="People"
          value={headline.people}
          note="called or texted, or were called"
          onClick={() => onTab("all")}
        />
        <Tile label="New" value={headline.new} note="first time in touch" />
        <Tile
          label="Never reached"
          value={headline.neverReached}
          note={`${pct(headline.neverReached)}% · no two-way contact`}
          alert={headline.neverReached > 0}
          onClick={() => onTab("never-reached")}
        />
        <Tile
          label="Needs follow-up"
          value={headline.needsFollowUp}
          note="reached, and spoke last"
          onClick={() => onTab("needs-follow-up")}
        />
        <Tile
          label="Reached"
          value={headline.reached}
          note="the Client spoke last"
          onClick={() => onTab("reached")}
        />
      </div>
      <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-zinc-800">
        {bar
          .filter((s) => counts[s] > 0)
          .map((s) => (
            <span
              key={s}
              title={`${STATE_LABEL[s]}: ${counts[s]}`}
              className={STATE_BAR[s]}
              style={{ width: `${pct(counts[s])}%` }}
            />
          ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-300">
        {bar.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", STATE_BAR[s])} aria-hidden />
            {STATE_LABEL[s]} <span className="tabular-nums text-zinc-400">{counts[s]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-zinc-400">
        Reached means two-way contact through CallSling: an answered call, or a call or text from
        the Client after the person reached out. A call or text back from the Client's own phone
        isn't seen.
      </p>
    </section>
  );
}

function Tile({
  label,
  value,
  note,
  alert,
  onClick,
}: {
  label: string;
  value: number;
  note: string;
  alert?: boolean;
  // A state's number opens its tab (story 41).
  onClick?: () => void;
}) {
  const className = cn(
    "rounded-xl p-4 text-left",
    alert ? "bg-rose-600" : "bg-zinc-800 ring-1 ring-inset ring-zinc-700",
    onClick && (alert ? "hover:bg-rose-500" : "hover:bg-zinc-700"),
  );
  const inner = (
    <>
      <span className={cn("block text-sm", alert ? "text-rose-100" : "text-zinc-400")}>
        {label}
      </span>
      <span className="mt-1 block text-3xl font-semibold tabular-nums">{value}</span>
      <span className={cn("mt-1 block text-xs", alert ? "text-rose-100" : "text-zinc-400")}>
        {note}
      </span>
    </>
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}, show them`}
      className={className}
    >
      {inner}
    </button>
  ) : (
    <div role="group" aria-label={label} className={className}>
      {inner}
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

// Each Source is a toggle that narrows the page to its people (#32's filter), kept in the address
// by the page and shared with Activity (story 58). Toggle buttons, not links, as the Source chips
// were.
export function SourcePicker({
  view,
  source,
  onSource,
  by = "people",
}: {
  view: ClientLeads;
  source: string | undefined;
  onSource: (source: string | undefined) => void;
  // Leads lists people by their latest Message's Source; Activity, its calls and texts by each
  // one's own Source (review 1 of #181).
  by?: "people" | "messages";
}) {
  const rows =
    by === "messages"
      ? view.activitySources.map((s) => ({ source: s.source, count: s.messages, never: undefined }))
      : view.bySource.map((s) => ({ source: s.source, count: s.people, never: s.neverReached }));
  if (rows.length === 0)
    return (
      <p className="text-sm text-zinc-500">
        {by === "messages" ? "Nothing came in." : "Nobody yet."}
      </p>
    );
  const all = rows.reduce((n, s) => n + s.count, 0);
  const unit = (count: number) =>
    by === "messages"
      ? count === 1
        ? "call or text"
        : "calls and texts"
      : count === 1
        ? "person"
        : "people";
  const option = (name: string | undefined, label: string, count: number, never?: number) => (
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
            {count} {unit(count)}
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
      {rows.map((s) => option(s.source, s.source, s.count, s.never))}
    </ul>
  );
}

const TABS: { tab: LeadsTab; label: string }[] = [
  { tab: "all", label: "All" },
  ...LEAD_STATES.map((state) => ({ tab: state, label: STATE_LABEL[state] })),
];

function LeadList({
  view,
  tab,
  openKey,
  onTab,
  onOpen,
  emptyNote,
}: {
  view: ClientLeads;
  tab: LeadsTab;
  openKey: string | undefined;
  onTab: (tab: LeadsTab) => void;
  onOpen: (lead: Lead) => void;
  emptyNote: ReactNode;
}) {
  const leads = leadsInTab(view, tab);
  return (
    <section
      aria-label="Leads"
      className="overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm"
    >
      <header className="space-y-2 border-b border-zinc-200 bg-zinc-50 px-5 py-3">
        <h2 className="font-semibold tracking-tight">{view.period.label}, latest contact first</h2>
        <div role="tablist" className="flex flex-wrap gap-0.5 rounded-lg bg-zinc-200 p-0.5">
          {TABS.map(({ tab: key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => onTab(key)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                tab === key ? "bg-white shadow" : "text-zinc-600 hover:text-zinc-900",
              )}
            >
              {label} <span className="tabular-nums opacity-60">{view.counts[key]}</span>
            </button>
          ))}
        </div>
        {tab === "needs-follow-up" && <p className="text-xs text-zinc-500">{FOLLOW_UP_NOTE}</p>}
      </header>
      <ul className="divide-y divide-zinc-100">
        {leads.map((lead) => (
          <LeadRow
            key={lead.key}
            lead={lead}
            open={lead.key === openKey}
            onOpen={() => onOpen(lead)}
          />
        ))}
      </ul>
      {leads.length === 0 && (
        <div className="p-8 text-center text-sm text-zinc-500">
          <p>
            {view.counts.all === 0
              ? `Nobody called or texted ${view.period.inWords}.`
              : "Nobody here."}
          </p>
          {view.counts.all === 0 && emptyNote && <div className="mt-2">{emptyNote}</div>}
        </div>
      )}
    </section>
  );
}

export function StateChip({ state }: { state: LeadState }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        state === "reached" && "bg-emerald-100 text-emerald-900",
        state === "needs-follow-up" && "bg-amber-100 text-amber-900",
        state === "never-reached" && "bg-rose-600 text-white",
      )}
    >
      {STATE_LABEL[state]}
    </span>
  );
}

const DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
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
              : lead.state === "needs-follow-up"
                ? "border-l-amber-400 hover:bg-zinc-50"
                : "border-l-transparent hover:bg-zinc-50",
        )}
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold tabular-nums">{formatPhone(lead.phoneNumber)}</span>
          <StateChip state={lead.state} />
          {lead.isNew && (
            <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-900">
              First time in touch
            </span>
          )}
          <span className="ml-auto truncate text-xs text-zinc-500">{lead.source}</span>
        </span>
        <span className="mt-1 block text-xs tabular-nums text-zinc-500">
          First {DATE.format(lead.firstAt)} · latest {formatCentral(lead.latestAt)}
        </span>
        <span className="mt-0.5 block text-sm text-zinc-700">{lead.sentence}</span>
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
          <h2 className="text-xl font-semibold tabular-nums">{formatPhone(lead.phoneNumber)}</h2>
          <StateChip state={lead.state} />
        </div>
        <p className="mt-1 text-sm text-sky-100">{lead.sentence}</p>
        {lead.state === "needs-follow-up" && (
          <p className="mt-1 text-xs text-sky-200">{FOLLOW_UP_NOTE}</p>
        )}
      </header>

      <div className="space-y-3 p-5">
        <Slot icon={<BriefcaseBusiness className="size-4" />} title="Outcome: not known yet">
          Whether this Lead became a Job, read from the Client's Jobs CRM in a later effort.
        </Slot>
        <Slot icon={<MessageSquareText className="size-4" />} title="From the calls: not yet">
          Name, address and what they asked for, read from the call transcripts, each labelled with
          the call it came from. A separate effort.
        </Slot>

        <ol aria-label="Conversation" className="space-y-2 pt-2">
          {lead.thread.map((turn) => (
            <TurnBubble key={turn.message.key} turn={turn} source={sourceOf(turn.message)} />
          ))}
        </ol>
      </div>
    </section>
  );
}

// A turn of the thread (#174, stories 44 to 48): the person's on the left, the Client's on the
// right. A call is pressed to hear, with its status and length; a missed one is the person's turn
// with no answer; a text shows what it said.
function TurnBubble({ turn, source }: { turn: Turn; source: string }) {
  const { message, side } = turn;
  const theirs = side === "person";
  return (
    <li
      aria-label={`${theirs ? "Them" : "The Client"}, ${message.channel}`}
      className={cn("flex", theirs ? "justify-start" : "justify-end")}
    >
      <div
        className={cn(
          "w-[85%] rounded-2xl border p-3 text-sm",
          theirs
            ? "rounded-bl-sm border-zinc-200 bg-zinc-50"
            : "rounded-br-sm border-sky-200 bg-sky-50",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-zinc-700">
            {theirs ? "Them" : "The Client"}
          </span>
          {message.channel === "text" ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-xs font-medium text-violet-800">
              <MessageSquareText className="size-3.5" aria-hidden />
              Text
            </span>
          ) : (
            <KindPill message={message} />
          )}
          {/* A stored 0 shows as 0:00; only a missing length shows nothing. */}
          {message.channel === "call" && message.durationSec !== null && (
            <span className="tabular-nums text-zinc-600">
              {formatDuration(message.durationSec)}
            </span>
          )}
          <span className="ml-auto text-xs tabular-nums text-zinc-500">
            {formatCentral(message.at)} · {source}
          </span>
        </div>
        {message.channel === "text" ? (
          <TextBody body={message.body} className="mt-2" />
        ) : kindOf(message) === "answered" ? (
          <CallRecording call={message} />
        ) : kindOf(message) === "missed" ? (
          <p className="mt-2 text-xs text-zinc-500">No answer.</p>
        ) : null}
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-zinc-500">
            Everything CallSling sent
          </summary>
          <VersionList message={message} />
        </details>
      </div>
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

export function KindPill({ message }: { message: Message }) {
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
