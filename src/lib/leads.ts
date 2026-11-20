// A Client's Leads over a period (#51, from #39's variant F; reworked by #174): who reached out,
// whether there was two-way contact, and whose move it is now, worked out from the Client's
// Messages so the page only lays it out. A Lead is one person's phone number, whether they called
// or texted or the Client called or texted them (#39; #64, story 45): Messages merge only
// when that is certain, so an inbound call with no caller number is a Lead of its own. Two
// Messages are the same person when their numbers read the same with phoneMatchDigits, however
// each delivery writes it (GLOSSARY.md, Lead; review 4 of #243, F9), the reading Jobs are matched by.
import { directionOf, formatDuration, type Message } from "./messages.ts";
import { phoneMatchDigits } from "./phone-match.ts";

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
  // The person's phone number as their first contact writes it, or an inbound call's own key for
  // a call with none. The address names it.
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
  // How the person and the Client were first in touch (firstContactOf): the person's own first
  // call or text, or, for someone only the Client called or texted, the Client's first one.
  firstContact: Message;
  // The Source of firstContact, as the CallSling page labels its tracking number: the Client's
  // replies never set it (#224, amended 2026-11-20).
  source: string;
};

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
  // by its Monday. Only the calls of one Source's people, if one is given.
  weeks: { label: string; calls: number }[];
};

// The period is the last 30 days; a custom range is deferred (#39).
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
  isOurs,
  now,
  source,
}: {
  messages: Message[];
  sourceOf: (message: Message) => string;
  // Whether a phone number is one of our tracking numbers.
  isOurs: (phoneNumber: string) => boolean;
  now: Date;
  source?: string | undefined;
}): ClientLeads {
  const since = now.getTime() - PERIOD_DAYS * DAY_MS;
  const everyone = everyLead({ messages, sourceOf, isOurs, now });
  // Each person's Lead key, by who they are: a Message joins its person's Lead however it writes
  // their number.
  const keyOf = new Map(everyone.map((lead) => [personOf(lead.firstContact, isOurs)!, lead.key]));
  const theirs = (lead: Lead) => source === undefined || lead.source === source;
  const inPeriod = everyone
    .filter((lead) => lead.latestAt.getTime() >= since)
    .sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());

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
  const periodMessages = messages
    .filter((m) => m.at.getTime() >= since)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const messagesBySource = new Map<string, number>();
  for (const message of periodMessages) {
    const itsSource = sourceOf(message);
    messagesBySource.set(itsSource, (messagesBySource.get(itsSource) ?? 0) + 1);
    if (source !== undefined && itsSource !== source) continue;
    const item: ActivityItem = {
      message,
      side: sideOf(message),
      leadKey: keyOf.get(personOf(message, isOurs) ?? "") ?? null,
      source: itsSource,
    };
    const label = DAY.format(message.at);
    if (activity.at(-1)?.label === label) activity.at(-1)!.items.push(item);
    else activity.push({ label, items: [item] });
  }

  const thisWeek = mondayOf(now);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({
    label: MONDAY.format(new Date((thisWeek - (WEEKS - 1 - i) * 7) * DAY_MS)),
    calls: 0,
  }));
  // A picked Source's people's calls, whichever number each call came in on, as the list counts
  // them (review of #51). Texts aren't calls.
  const calls = everyone.filter(theirs).flatMap((lead) => lead.messages);
  for (const message of calls.filter((m) => m.channel === "call")) {
    const i = WEEKS - 1 - (thisWeek - mondayOf(message.at)) / 7;
    if (i >= 0 && i < WEEKS) weeks[i]!.calls++;
  }

  const count = (keep: (lead: Lead) => boolean) => leads.filter(keep).length;
  const inState = (state: LeadState) => count((l) => l.state === state);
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
      new: count((l) => l.isNew),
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
  };
}

// A tab's Leads, in the list's order.
export function leadsInTab(view: ClientLeads, tab: LeadsTab): Lead[] {
  return tab === "all" ? view.leads : view.leads.filter((lead) => lead.state === tab);
}

// Every Lead the Client's Messages make, whenever they were in touch, in no particular order:
// the period's are clientLeads', and matching Jobs to Leads (src/lib/reconciliation.ts) takes all.
export function everyLead({
  messages,
  sourceOf,
  isOurs,
  now,
}: {
  messages: Message[];
  sourceOf: (message: Message) => string;
  isOurs: (phoneNumber: string) => boolean;
  now: Date;
}): Lead[] {
  const byPerson = new Map<string, Message[]>();
  for (const message of messages) {
    const key = personOf(message, isOurs);
    if (key === null) continue;
    const theirs = byPerson.get(key) ?? [];
    theirs.push(message);
    byPerson.set(key, theirs);
  }
  const since = now.getTime() - PERIOD_DAYS * DAY_MS;
  return [...byPerson.entries()].map(([key, theirs]): Lead => {
    const sorted = theirs.sort((a, b) => b.at.getTime() - a.at.getTime());
    const thread = [...sorted].reverse().map((message) => ({ message, side: sideOf(message) }));
    const state = stateOf(thread);
    const firstContact = firstContactOf(sorted);
    return {
      key: numberOf(firstContact, isOurs) ?? key,
      phoneNumber: numberOf(sorted[0]!, isOurs),
      messages: sorted,
      thread,
      state,
      isNew: sorted.at(-1)!.at.getTime() >= since,
      firstAt: sorted.at(-1)!.at,
      latestAt: sorted[0]!.at,
      sentence: sentenceOf(thread, state),
      firstContact,
      source: sourceOf(firstContact),
    };
  });
}

// A person's first contact, from their Messages newest first: their first inbound Message, or the
// Client's first outbound one when they never called or texted (#224, amended 2026-11-20: someone
// the Client only called or texted from a Royal Bully number is a Lead too).
export function firstContactOf(messages: Message[]): Message {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (directionOf(messages[i]!) === "inbound") return messages[i]!;
  }
  return messages.at(-1)!;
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

// Who a Message is with, the same for every Message with that person: their number read with
// phoneMatchDigits, or as stored when it can't be read. An inbound Message's person is who called
// or texted; one with no number is a Lead of its own, as before. An outbound Message's is its
// person's number, or none.
function personOf(message: Message, isOurs: (phoneNumber: string) => boolean): string | null {
  const number = numberOf(message, isOurs);
  if (number === null) return directionOf(message) === "inbound" ? message.key : null;
  return phoneMatchDigits(number) ?? number;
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
