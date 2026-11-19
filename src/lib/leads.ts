// A Client's Leads over a period (#51, from #39's variant F): who called or texted, whether they
// were reached, and what happened, worked out from the Client's Messages so the page only lays it
// out. A Lead is one phone number, whether it called or texted (#39; #64, story 45):
// Messages merge only when that is certain, so a call with no caller number is a Lead of its own.
import { formatDuration, type Message } from "@/lib/messages";

// CallSling's own statuses, read as three kinds. Its values are mixed in case, and an empty or
// unrecognised one is "unknown": counted as a call, but neither answered nor missed.
export type CallKind = "answered" | "missed" | "unknown";

// A text is neither: only an answered call reaches a person.
export function kindOf(message: Message): CallKind {
  const status = (message.status ?? "").toLowerCase();
  if (status === "completed" || status === "recording") return "answered";
  if (["missed", "no-answer", "busy", "failed"].includes(status)) return "missed";
  return "unknown";
}

// Never reached: not one answered call (the leak). Follow-up: reached before and in touch again
// by call or text, whatever happened this time. Reached: answered, maybe after missed calls or
// texts (#39 and #77: the latest contact decides, and a text is a contact from the person).
// Worked out over every Message the app holds, so someone reached months ago and texting today is
// a Follow-up.
export type LeadState = "reached" | "follow-up" | "never-reached";

export type Lead = {
  // The phone number, or the call's own key for a call with none. The address names it.
  key: string;
  callerNumber: string | null;
  // Every call and text the app holds from this number, newest first, not only the period's.
  messages: Message[];
  state: LeadState;
  // Its first Message the app holds is in the period.
  isNew: boolean;
  // What happened, in words, so the list reads without clicking (#39): "Called 3 times
  // since Oct 11 · texted once · missed twice, answered once · last talked Oct 17 for 2:45".
  sentence: string;
  // The Source of its latest Message, as the CallSling page labels its tracking number.
  source: string;
  // Its latest Message in the period, which places it in the list: with a range that ended
  // before its latest Message, not that one.
  latest: Message;
};

// A range of whole Central days, as YYYY-MM-DD, `from` no later than `to` (review 1 of #239: a
// Client whose calls are all older than the last 30 days, Oak Point's 2025 ones, is browsed by
// range). With none, the period is the last 30 days, rolling.
export type Period = { from: string; to: string };

export type ClientLeads = {
  // Leads with a call or text in the period, the latest first; one Source's only, if one is given.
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
  // by its Monday. With a range, the weeks end with its last, and go back 26 weeks or to its
  // first, whichever is further; their names carry the year. Only the calls of one Source's
  // people, if one is given.
  weeks: { label: string; calls: number }[];
  // The period shown: a range, or the last 30 days, whose dates are the Central days it touches.
  // `label` heads the page ("Last 30 days", "Jan 5, 2025 – Jan 31, 2025"); `inWords` ends a
  // sentence ("in the last 30 days", "between Jan 5, 2025 and Jan 31, 2025").
  period: Period & { custom: boolean; label: string; inWords: string };
};

// The period with no range given: the last 30 days.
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
const FULL_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

// The moment a Central calendar day (YYYY-MM-DD) starts: 05:00 UTC in daylight time, 06:00 in
// standard time. Daylight saving changes at 2 AM, never at midnight.
function centralStart(date: string): number {
  const utc = Date.parse(`${date}T00:00:00Z`);
  for (const hours of [5, 6]) {
    const t = utc + hours * 3_600_000;
    if (ISO_DATE.format(t) === date && ISO_DATE.format(t - 1) !== date) return t;
  }
  return utc + 6 * 3_600_000;
}

// The day after a YYYY-MM-DD date.
function nextDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

// A range from the address, or undefined unless both are real dates and `from` isn't after `to`.
export function periodOf(from: string | undefined, to: string | undefined): Period | undefined {
  // A day of the calendar is one that parses and names itself back: 2025-02-30 parses as March 2,
  // and 2025-13-01 doesn't parse, so it's never formatted (review 2 of #239, F5).
  const real = (date: string | undefined): date is string => {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const t = Date.parse(`${date}T00:00:00Z`);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === date;
  };
  return real(from) && real(to) && from <= to ? { from, to } : undefined;
}

// The Central days of the first and last of `messages`, the range holding every one; null for
// none. A Client with nothing in the last 30 days is pointed to it.
export function heldPeriod(messages: Message[]): Period | null {
  if (messages.length === 0) return null;
  const times = messages.map((m) => m.at.getTime());
  return {
    from: ISO_DATE.format(Math.min(...times)),
    to: ISO_DATE.format(Math.max(...times)),
  };
}

// "Jan 5, 2025", a Central day.
export function dayLabel(date: string): string {
  return FULL_DATE.format(Date.parse(`${date}T00:00:00Z`));
}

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
  period,
}: {
  messages: Message[];
  sourceOf: (message: Message) => string;
  now: Date;
  source?: string | undefined;
  period?: Period | undefined;
}): ClientLeads {
  const byCaller = new Map<string, Message[]>();
  for (const message of messages) {
    const key = message.callerNumber ?? message.key;
    const theirs = byCaller.get(key) ?? [];
    theirs.push(message);
    byCaller.set(key, theirs);
  }
  // A range is its days whole; the last 30 days end now, and nothing is later.
  const since = period ? centralStart(period.from) : now.getTime() - PERIOD_DAYS * DAY_MS;
  const until = period ? centralStart(nextDay(period.to)) : Infinity;
  const within = (m: Message) => m.at.getTime() >= since && m.at.getTime() < until;
  const everyone = [...byCaller.entries()].map(([key, theirs]): Lead => {
    const sorted = theirs.sort((a, b) => b.at.getTime() - a.at.getTime());
    return {
      key,
      callerNumber: sorted[0]!.callerNumber,
      messages: sorted,
      state: stateOf(sorted),
      isNew: sorted.at(-1)!.at.getTime() >= since,
      sentence: sentenceOf(sorted),
      source: sourceOf(sorted[0]!),
      latest: sorted.find(within) ?? sorted[0]!,
    };
  });
  const theirs = (lead: Lead) => source === undefined || lead.source === source;
  const inPeriod = everyone
    .filter((lead) => within(lead.latest))
    .sort((a, b) => b.latest.at.getTime() - a.latest.at.getTime());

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
    const label = DAY.format(lead.latest.at);
    if (days.at(-1)?.label === label) days.at(-1)!.leads.push(lead);
    else days.push({ label, leads: [lead] });
  }

  const thisWeek = mondayOf(period ? new Date(until - 1) : now);
  const count = period ? Math.max(WEEKS, (thisWeek - mondayOf(new Date(since))) / 7 + 1) : WEEKS;
  const name = period ? FULL_DATE : MONDAY;
  const weeks = Array.from({ length: count }, (_, i) => ({
    label: name.format(new Date((thisWeek - (count - 1 - i) * 7) * DAY_MS)),
    calls: 0,
  }));
  // A picked Source's people's calls, whichever number each call came in on, as the list counts
  // them (review of #51). Texts aren't calls. A range's weeks count only its own days' calls: its
  // first and last weeks run past it (review 2 of #239, F7).
  const calls = everyone.filter(theirs).flatMap((lead) => lead.messages);
  const counted = (m: Message) => m.channel === "call" && (!period || within(m));
  for (const message of calls.filter(counted)) {
    const i = count - 1 - (thisWeek - mondayOf(message.at)) / 7;
    if (i >= 0 && i < count) weeks[i]!.calls++;
  }

  const tally = (keep: (lead: Lead) => boolean) => leads.filter(keep).length;
  return {
    leads,
    headline: {
      people: leads.length,
      new: tally((l) => l.isNew),
      reached: tally((l) => l.state === "reached"),
      followUps: tally((l) => l.state === "follow-up"),
      neverReached: tally((l) => l.state === "never-reached"),
    },
    days,
    bySource,
    weeks,
    period: period
      ? {
          ...period,
          custom: true,
          label:
            period.from === period.to
              ? dayLabel(period.from)
              : `${dayLabel(period.from)} – ${dayLabel(period.to)}`,
          inWords:
            period.from === period.to
              ? `on ${dayLabel(period.from)}`
              : `between ${dayLabel(period.from)} and ${dayLabel(period.to)}`,
        }
      : {
          from: ISO_DATE.format(since),
          to: ISO_DATE.format(now),
          custom: false,
          label: `Last ${PERIOD_DAYS} days`,
          inWords: `in the last ${PERIOD_DAYS} days`,
        },
  };
}

// `messages` newest first.
function stateOf(messages: Message[]): LeadState {
  const { answered } = callsOf(messages);
  if (answered.length === 0) return "never-reached";
  const latest = messages[0]!.at.getTime();
  return answered.some((m) => m.at.getTime() < latest) ? "follow-up" : "reached";
}

// `messages` newest first. Calls come first, then texts; missed and answered counts show once
// there is more than one call or a missed one; "last talked" is the latest answered call. Someone
// who only texted has nothing to answer.
function sentenceOf(messages: Message[]): string {
  const { calls, texts, missed, answered } = callsOf(messages);
  const parts: string[] = [];
  if (calls.length) parts.push(`Called ${timesSince(calls)}`);
  if (texts.length)
    parts.push(calls.length ? `texted ${times(texts.length)}` : `Texted ${timesSince(texts)}`);
  if (calls.length === 0) return parts.join(" · ");
  const counts = [
    missed && `missed ${times(missed)}`,
    answered.length && `answered ${times(answered.length)}`,
  ].filter(Boolean);
  if ((calls.length > 1 || missed) && counts.length) parts.push(counts.join(", "));
  const last = answered[0];
  if (!last) parts.push("never answered");
  else {
    // A stored 0 is a length, "0:00"; only a missing one says nothing.
    const length = last.durationSec !== null ? ` for ${formatDuration(last.durationSec)}` : "";
    parts.push(`last talked ${DATE.format(last.at)}${length}`);
  }
  return parts.join(" · ");
}

// `messages` newest first, and each list keeps that order. One reading of a Lead's calls for both
// its state and its sentence (#159), so the two can't disagree on which calls were answered.
function callsOf(messages: Message[]): {
  calls: Message[];
  texts: Message[];
  missed: number;
  answered: Message[];
} {
  const calls = messages.filter((m) => m.channel === "call");
  return {
    calls,
    texts: messages.filter((m) => m.channel === "text"),
    missed: calls.filter((m) => kindOf(m) === "missed").length,
    answered: calls.filter((m) => kindOf(m) === "answered"),
  };
}

// `messages` newest first: "once", or "3 times since Oct 11".
function timesSince(messages: Message[]): string {
  return messages.length === 1
    ? "once"
    : `${messages.length} times since ${DATE.format(messages.at(-1)!.at)}`;
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}
