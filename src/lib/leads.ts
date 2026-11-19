// A Client's Leads over a period (#51, from #39's variant F; reworked by #174): who reached out,
// whether there was two-way contact, and whose move it is now, worked out from the Client's
// Messages so the page only lays it out. A Lead is one person's phone number, whether they called
// or texted or the Client called or texted them (#39; #64, story 45): Messages merge only
// when that is certain, so an inbound call with no caller number is a Lead of its own.
import { directionOf, formatDuration, type Message } from "@/lib/messages";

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

// The glossary's states (#173), as #174 settles them. Two-way contact is an answered call either
// way, or a call or text from the Client after a Message from the person. Never reached: none.
// Needs follow-up: reached, and the latest Message is the person's and isn't an answered call, so
// the next move is the Client's. Reached: reached, and nothing waits. Worked out over every Message
// the app holds, so someone reached months ago is still Reached. Each Lead has exactly one, the
// most urgent winning, in this order.
export const LEAD_STATES = ["never-reached", "needs-follow-up", "reached"] as const;
export type LeadState = (typeof LEAD_STATES)[number];

// The Leads tabs: All, then one per state, so the three counts add up to All. New is a marker on a
// row, not a tab (#174).
export type LeadsTab = "all" | LeadState;

// Whose turn a Message is: the person's (inbound) or the Client's (outbound).
export type Side = "person" | "client";

export type Turn = { message: Message; side: Side };

export type Lead = {
  // The person's phone number, or an inbound call's own key for a call with none. The address
  // names it.
  key: string;
  phoneNumber: string | null;
  // Every Message the app holds with this person, newest first, not only the period's.
  messages: Message[];
  // The same Messages oldest first, as a conversation (#174, story 44).
  thread: Turn[];
  state: LeadState;
  // Its first Message the app holds is in the period: "first time in touch".
  isNew: boolean;
  firstAt: Date;
  latestAt: Date;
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

// One Message in Activity, with its Lead, or null for an outbound Message whose person can't be
// told apart (both numbers ours, or neither), which joins no Lead (#174, story 54).
export type ActivityItem = { message: Message; side: Side; leadKey: string | null; source: string };

export type ActivityDay = { label: string; items: ActivityItem[] };

export type ClientLeads = {
  // Leads with a Message in the period, the latest first; one Source's only, if one is given.
  leads: Lead[];
  // How many of `leads` each tab holds; the three states add up to All.
  counts: Record<LeadsTab, number>;
  headline: {
    people: number;
    new: number;
    neverReached: number;
    needsFollowUp: number;
    reached: number;
  };
  // Every Lead with a Message in the period, whatever the Source, by key: Activity opens a Lead
  // from any Message it lists.
  byKey: Map<string, Lead>;
  // Every Message of the period under a heading per Central day, the latest first; one Source's
  // only (each Message's own), if one is given.
  activity: ActivityDay[];
  // Every Source of the period's Leads, the most people first, whichever Source is picked, so
  // another can be picked.
  bySource: { source: string; people: number; neverReached: number }[];
  // Every Source of the period's Messages, each Message's own, the most Messages first, whichever
  // Source is picked: Activity's, as it filters each Message by its own Source, so a Lead's older
  // Message or one that joins no Lead has its Source here too (review 1 of #181).
  activitySources: { source: string; messages: number }[];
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

// A range as the page heads it: "Jan 5, 2025 – Jan 31, 2025", or the one day.
export function periodLabel(period: Period): string {
  return period.from === period.to
    ? dayLabel(period.from)
    : `${dayLabel(period.from)} – ${dayLabel(period.to)}`;
}

// The Monday of a moment's Central week, as a day number since 1970-01-01 (a Thursday).
function mondayOf(date: Date): number {
  const day = Date.parse(ISO_DATE.format(date)) / DAY_MS;
  return day - ((day + 3) % 7);
}

export function clientLeads({
  messages,
  sourceOf,
  isOurs,
  now,
  source,
  period,
}: {
  messages: Message[];
  sourceOf: (message: Message) => string;
  // Whether a phone number is one of our tracking numbers.
  isOurs: (phoneNumber: string) => boolean;
  now: Date;
  source?: string | undefined;
  period?: Period | undefined;
}): ClientLeads {
  const keyOf = new Map<Message, string | null>();
  const byPerson = new Map<string, Message[]>();
  for (const message of messages) {
    const key = personOf(message, isOurs);
    keyOf.set(message, key);
    if (key === null) continue;
    const theirs = byPerson.get(key) ?? [];
    theirs.push(message);
    byPerson.set(key, theirs);
  }
  // A range is its days whole; the last 30 days end now, and nothing is later.
  const since = period ? centralStart(period.from) : now.getTime() - PERIOD_DAYS * DAY_MS;
  const until = period ? centralStart(nextDay(period.to)) : Infinity;
  const within = (m: Message) => m.at.getTime() >= since && m.at.getTime() < until;
  const everyone = [...byPerson.entries()].map(([key, theirs]): Lead => {
    const sorted = theirs.sort((a, b) => b.at.getTime() - a.at.getTime());
    const thread = [...sorted].reverse().map((message) => ({ message, side: sideOf(message) }));
    const state = stateOf(thread);
    return {
      key,
      phoneNumber: numberOf(sorted[0]!, isOurs),
      messages: sorted,
      thread,
      state,
      isNew: sorted.at(-1)!.at.getTime() >= since,
      firstAt: sorted.at(-1)!.at,
      latestAt: sorted[0]!.at,
      sentence: sentenceOf(thread, state),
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

  // Sorted here, so the order never rests on the caller's.
  const activity: ActivityDay[] = [];
  const periodMessages = messages.filter(within).sort((a, b) => b.at.getTime() - a.at.getTime());
  const messagesBySource = new Map<string, number>();
  for (const message of periodMessages) {
    const itsSource = sourceOf(message);
    messagesBySource.set(itsSource, (messagesBySource.get(itsSource) ?? 0) + 1);
    if (source !== undefined && itsSource !== source) continue;
    const item: ActivityItem = {
      message,
      side: sideOf(message),
      leadKey: keyOf.get(message) ?? null,
      source: itsSource,
    };
    const label = DAY.format(message.at);
    if (activity.at(-1)?.label === label) activity.at(-1)!.items.push(item);
    else activity.push({ label, items: [item] });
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
  const inState = (state: LeadState) => tally((l) => l.state === state);
  return {
    leads,
    counts: {
      all: leads.length,
      "never-reached": inState("never-reached"),
      "needs-follow-up": inState("needs-follow-up"),
      reached: inState("reached"),
    },
    headline: {
      people: leads.length,
      new: tally((l) => l.isNew),
      neverReached: inState("never-reached"),
      needsFollowUp: inState("needs-follow-up"),
      reached: inState("reached"),
    },
    byKey: new Map(inPeriod.map((lead) => [lead.key, lead])),
    activity,
    bySource,
    activitySources: [...messagesBySource.entries()]
      .map(([source, messages]) => ({ source, messages }))
      .sort((a, b) => b.messages - a.messages || a.source.localeCompare(b.source)),
    weeks,
    period: period
      ? {
          ...period,
          custom: true,
          label: periodLabel(period),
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

// A tab's Leads, in the list's order.
export function leadsInTab(view: ClientLeads, tab: LeadsTab): Lead[] {
  return tab === "all" ? view.leads : view.leads.filter((lead) => lead.state === tab);
}

// Activity narrowed by Channel and by side (#174, stories 56 and 57); a day left empty drops.
export function filterActivity(
  activity: ActivityDay[],
  { channel, side }: { channel?: Message["channel"] | undefined; side?: Side | undefined },
): ActivityDay[] {
  return activity
    .map((day) => ({
      ...day,
      items: day.items.filter(
        (item) =>
          (channel === undefined || item.message.channel === channel) &&
          (side === undefined || item.side === side),
      ),
    }))
    .filter((day) => day.items.length > 0);
}

export function sideOf(message: Message): Side {
  return directionOf(message) === "outbound" ? "client" : "person";
}

// The Lead a Message joins. An inbound Message's person is who called or texted; one with no number
// is a Lead of its own, as before. An outbound Message's is its person's number, or none.
function personOf(message: Message, isOurs: (phoneNumber: string) => boolean): string | null {
  if (directionOf(message) === "inbound") return message.callerNumber ?? message.key;
  return numberOf(message, isOurs);
}

// The person's number. On an outbound Message it is whichever of its two numbers isn't one of our
// tracking numbers, as CallSling names the person as the caller on a call and the sender on a text
// (read 2026-11-09); with both ours, neither, or one missing, nobody can be told apart (#174).
function numberOf(message: Message, isOurs: (phoneNumber: string) => boolean): string | null {
  if (directionOf(message) === "inbound") return message.callerNumber;
  const { callerNumber, trackingNumber } = message;
  if (callerNumber === null || trackingNumber === null) return null;
  const notOurs = [callerNumber, trackingNumber].filter((n) => !isOurs(n));
  return notOurs.length === 1 ? notOurs[0]! : null;
}

function answered(message: Message): boolean {
  return message.channel === "call" && kindOf(message) === "answered";
}

// `thread` oldest first.
function stateOf(thread: Turn[]): LeadState {
  let heard = false;
  let reached = false;
  for (const { message, side } of thread) {
    if (answered(message) || (side === "client" && heard)) reached = true;
    if (side === "person") heard = true;
  }
  if (!reached) return "never-reached";
  const latest = thread.at(-1)!;
  return latest.side === "person" && !answered(latest.message) ? "needs-follow-up" : "reached";
}

// `thread` oldest first. The person's calls come first, then their texts, then the Client's;
// missed and answered counts show once the person called more than once or a call was missed;
// "last talked" is the latest answered call either way. Someone who only texted has nothing to
// answer.
function sentenceOf(thread: Turn[], state: LeadState): string {
  const newestFirst = [...thread].reverse();
  const theirs = newestFirst.filter((t) => t.side === "person").map((t) => t.message);
  const ours = newestFirst.filter((t) => t.side === "client").map((t) => t.message);
  const calls = theirs.filter((m) => m.channel === "call");
  const texts = theirs.filter((m) => m.channel === "text");
  const missed = calls.filter((m) => kindOf(m) === "missed").length;
  const answeredCalls = calls.filter(answered).length;
  const parts: string[] = [];
  if (calls.length) parts.push(`Called ${timesSince(calls)}`);
  if (texts.length)
    parts.push(calls.length ? `texted ${times(texts.length)}` : `Texted ${timesSince(texts)}`);
  const counts = [
    missed && `missed ${times(missed)}`,
    answeredCalls && `answered ${times(answeredCalls)}`,
  ].filter(Boolean);
  if ((calls.length > 1 || missed) && counts.length) parts.push(counts.join(", "));
  const callsBack = ours.filter((m) => m.channel === "call").length;
  const textsBack = ours.length - callsBack;
  if (callsBack) parts.push(`the Client called ${times(callsBack)}`);
  if (textsBack) parts.push(`the Client texted ${times(textsBack)}`);
  const last = newestFirst.map((t) => t.message).find(answered);
  if (last) {
    // A stored 0 is a length, "0:00"; only a missing one says nothing.
    const length = last.durationSec !== null ? ` for ${formatDuration(last.durationSec)}` : "";
    parts.push(`last talked ${DATE.format(last.at)}${length}`);
  } else if (calls.length && state === "never-reached") parts.push("never answered");
  const sentence = parts.join(" · ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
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
