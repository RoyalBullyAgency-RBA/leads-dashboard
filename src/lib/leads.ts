// A Client's Leads over a period (#51, from #39's variant F): who called, whether they were
// reached, and what happened, worked out from the Client's Messages so the page only lays it out.
// For calls, a Lead is one caller number (Stefan, #39): Messages merge only when that is certain,
// so a call with no caller number is a Lead of its own.
import { formatDuration, type Message } from "@/lib/messages";

// CallSling's own statuses, read as three kinds. Its values are mixed in case, and an empty or
// unrecognised one is "unknown": counted as a call, but neither answered nor missed.
export type CallKind = "answered" | "missed" | "unknown";

export function kindOf(message: Message): CallKind {
  const status = (message.status ?? "").toLowerCase();
  if (status === "completed" || status === "recording") return "answered";
  if (["missed", "no-answer", "busy", "failed"].includes(status)) return "missed";
  return "unknown";
}

// Never reached: not one answered call (the leak). Follow-up: reached before and calling again,
// whatever happened this time. Reached: answered, maybe after missed calls (Stefan, #39). Worked
// out over every call the app holds, so someone reached months ago and calling today is a
// Follow-up.
export type LeadState = "reached" | "follow-up" | "never-reached";

export type Lead = {
  // The caller number, or the call's own key for a call with none. The address names it.
  key: string;
  callerNumber: string | null;
  // Every call the app holds from this caller, newest first, not only the period's.
  calls: Message[];
  state: LeadState;
  // Its first call the app holds is in the period.
  isNew: boolean;
  // What happened, in words, so the list reads without clicking (Stefan, #39): "Called 3 times
  // since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45".
  sentence: string;
  // The Source of its latest call, as the CallSling page labels its tracking number.
  source: string;
};

export type ClientLeads = {
  // Leads with a call in the period, the latest call first; one Source's only, if one is given.
  leads: Lead[];
  headline: {
    people: number;
    new: number;
    reached: number;
    followUps: number;
    neverReached: number;
  };
  // The same Leads under a heading per Central day, the latest day first.
  days: { label: string; leads: Lead[] }[];
  // Every Source of the period's Leads, the most people first, whichever Source is picked, so
  // another can be picked.
  bySource: { source: string; people: number; neverReached: number }[];
  // Calls per Central week, Monday to Sunday, the last 26 weeks ending with this one, each named
  // by its Monday. Only the calls of one Source's people, if one is given.
  weeks: { label: string; calls: number }[];
};

// The period is the last 30 days; a custom range is deferred (Stefan, #39).
export const PERIOD_DAYS = 30;
const WEEKS = 26;
const DAY_MS = 86_400_000;

// Central, matching the Clients' Texas hours and the rest of the app.
const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  weekday: "long",
  month: "long",
  day: "numeric",
});
const DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
});
// A Central calendar date as YYYY-MM-DD, to count whole days without daylight saving in the way.
const ISO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const MONDAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

// The Monday of a moment's Central week, as a day number since 1970-01-01 (a Thursday).
function mondayOf(date: Date): number {
  const day = Date.parse(ISO_DATE.format(date)) / DAY_MS;
  return day - ((day + 3) % 7);
}

export function clientLeads({
  messages,
  sourceOf,
  now,
  source,
}: {
  messages: Message[];
  sourceOf: (message: Message) => string;
  now: Date;
  source?: string | undefined;
}): ClientLeads {
  const byCaller = new Map<string, Message[]>();
  for (const message of messages) {
    const key = message.callerNumber ?? message.key;
    const calls = byCaller.get(key) ?? [];
    calls.push(message);
    byCaller.set(key, calls);
  }
  const since = now.getTime() - PERIOD_DAYS * DAY_MS;
  const everyone = [...byCaller.entries()].map(([key, calls]): Lead => {
    const sorted = calls.sort((a, b) => b.at.getTime() - a.at.getTime());
    return {
      key,
      callerNumber: sorted[0]!.callerNumber,
      calls: sorted,
      state: stateOf(sorted),
      isNew: sorted.at(-1)!.at.getTime() >= since,
      sentence: sentenceOf(sorted),
      source: sourceOf(sorted[0]!),
    };
  });
  const theirs = (lead: Lead) => source === undefined || lead.source === source;
  const inPeriod = everyone
    .filter((lead) => lead.calls[0]!.at.getTime() >= since)
    .sort((a, b) => b.calls[0]!.at.getTime() - a.calls[0]!.at.getTime());

  const sources = new Map<string, { source: string; people: number; neverReached: number }>();
  for (const lead of inPeriod) {
    const row = sources.get(lead.source) ?? { source: lead.source, people: 0, neverReached: 0 };
    row.people++;
    if (lead.state === "never-reached") row.neverReached++;
    sources.set(lead.source, row);
  }
  const bySource = [...sources.values()].sort(
    (a, b) => b.people - a.people || a.source.localeCompare(b.source),
  );
  const leads = inPeriod.filter(theirs);

  const days: ClientLeads["days"] = [];
  for (const lead of leads) {
    const label = DAY.format(lead.calls[0]!.at);
    if (days.at(-1)?.label === label) days.at(-1)!.leads.push(lead);
    else days.push({ label, leads: [lead] });
  }

  const thisWeek = mondayOf(now);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({
    label: MONDAY.format(new Date((thisWeek - (WEEKS - 1 - i) * 7) * DAY_MS)),
    calls: 0,
  }));
  // A picked Source's people's calls, whichever number each call came in on, as the list counts
  // them (review of #51).
  for (const message of everyone.filter(theirs).flatMap((lead) => lead.calls)) {
    const i = WEEKS - 1 - (thisWeek - mondayOf(message.at)) / 7;
    if (i >= 0 && i < WEEKS) weeks[i]!.calls++;
  }

  const count = (keep: (lead: Lead) => boolean) => leads.filter(keep).length;
  return {
    leads,
    headline: {
      people: leads.length,
      new: count((l) => l.isNew),
      reached: count((l) => l.state === "reached"),
      followUps: count((l) => l.state === "follow-up"),
      neverReached: count((l) => l.state === "never-reached"),
    },
    days,
    bySource,
    weeks,
  };
}

// `calls` newest first.
function stateOf(calls: Message[]): LeadState {
  const answered = calls.filter((m) => kindOf(m) === "answered");
  if (answered.length === 0) return "never-reached";
  const latest = calls[0]!.at.getTime();
  return answered.some((m) => m.at.getTime() < latest) ? "follow-up" : "reached";
}

// `calls` newest first. Missed and answered counts show once there is more than one call or a
// missed one; "last talked" is the latest answered call.
function sentenceOf(calls: Message[]): string {
  const missed = calls.filter((m) => kindOf(m) === "missed").length;
  const answered = calls.filter((m) => kindOf(m) === "answered");
  const parts = [
    calls.length === 1
      ? "Called once"
      : `Called ${calls.length} times since ${DATE.format(calls.at(-1)!.at)}`,
  ];
  const counts = [
    missed && `missed ${times(missed)}`,
    answered.length && `answered ${times(answered.length)}`,
  ].filter(Boolean);
  if ((calls.length > 1 || missed) && counts.length) parts.push(counts.join(", "));
  const last = answered[0];
  if (!last) parts.push("never answered");
  else {
    const length = last.durationSec ? ` for ${formatDuration(last.durationSec)}` : "";
    parts.push(`last talked ${DATE.format(last.at)}${length}`);
  }
  return parts.join(" · ");
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}
