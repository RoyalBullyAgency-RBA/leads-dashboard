import { directionOf, formatDuration, type Message } from "@/lib/messages";
import { phoneMatchDigits } from "@/lib/phone-match";

// CallSling mixes the case of its statuses and leaves some empty.
export type CallKind = "answered" | "missed" | "unknown";

export function kindOf(message: Message): CallKind {
  const status = (message.status ?? "").toLowerCase();
  if (status === "completed" || status === "recording") return "answered";
  if (["missed", "no-answer", "busy", "failed"].includes(status)) return "missed";
  return "unknown";
}

export const LEAD_STATES = ["never-reached", "needs-follow-up", "reached"] as const;
export type LeadState = (typeof LEAD_STATES)[number];

export type LeadsTab = "all" | LeadState;

export type Side = "person" | "client";

export type Turn = { message: Message; side: Side };

export type Lead = {
  key: string;
  phoneNumber: string | null;
  messages: Message[];
  thread: Turn[];
  state: LeadState;
  isNew: boolean;
  firstAt: Date;
  latestAt: Date;
  sentence: string;
  firstContact: Message;
  source: string;
};

export type ActivityItem = { message: Message; side: Side; leadKey: string | null; source: string };

export type ActivityDay = { label: string; items: ActivityItem[] };

export type ClientLeads = {
  leads: Lead[];
  counts: Record<LeadsTab, number>;
  headline: {
    people: number;
    new: number;
    neverReached: number;
    needsFollowUp: number;
    reached: number;
  };
  byKey: Map<string, Lead>;
  activity: ActivityDay[];
  bySource: { source: string; people: number; neverReached: number }[];
  activitySources: { source: string; messages: number }[];
  weeks: { label: string; calls: number }[];
};

export const PERIOD_DAYS = 30;
const WEEKS = 26;
const DAY_MS = 86_400_000;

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
// Counts whole days without daylight saving.
const ISO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const MONDAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

// Day 0, 1970-01-01, was a Thursday.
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

export function leadsInTab(view: ClientLeads, tab: LeadsTab): Lead[] {
  return tab === "all" ? view.leads : view.leads.filter((lead) => lead.state === tab);
}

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

export function firstContactOf(messages: Message[]): Message {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (directionOf(messages[i]!) === "inbound") return messages[i]!;
  }
  return messages.at(-1)!;
}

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

function personOf(message: Message, isOurs: (phoneNumber: string) => boolean): string | null {
  const number = numberOf(message, isOurs);
  if (number === null) return directionOf(message) === "inbound" ? message.key : null;
  return phoneMatchDigits(number) ?? number;
}

// CallSling may name the person at either end of an outbound Message.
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

function hasTwoWayContact(oldestFirst: Turn[]): boolean {
  const firstFromPerson = oldestFirst.findIndex((turn) => turn.side === "person");
  const clientReplied =
    firstFromPerson !== -1 &&
    oldestFirst.slice(firstFromPerson).some((turn) => turn.side === "client");
  return clientReplied || oldestFirst.some((turn) => answered(turn.message));
}

function nextMoveIsTheClients(oldestFirst: Turn[]): boolean {
  const latest = oldestFirst.at(-1)!;
  return latest.side === "person" && !answered(latest.message);
}

function stateOf(oldestFirst: Turn[]): LeadState {
  if (!hasTwoWayContact(oldestFirst)) return "never-reached";
  return nextMoveIsTheClients(oldestFirst) ? "needs-follow-up" : "reached";
}

function sentenceOf(oldestFirst: Turn[], state: LeadState): string {
  const newestFirst = [...oldestFirst].reverse();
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
    const length = last.durationSec !== null ? ` for ${formatDuration(last.durationSec)}` : "";
    parts.push(`last talked ${DATE.format(last.at)}${length}`);
  } else if (calls.length && state === "never-reached") parts.push("never answered");
  const sentence = parts.join(" · ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function timesSince(newestFirst: Message[]): string {
  return newestFirst.length === 1
    ? "once"
    : `${newestFirst.length} times since ${DATE.format(newestFirst.at(-1)!.at)}`;
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}
