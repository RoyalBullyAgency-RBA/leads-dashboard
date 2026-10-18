// CallSling deliveries read as Messages (#23), worked out when the page reads them: the stored
// delivery stays the record, exactly as received. Written against the real `user.call` delivery of
// 2026-10-17; nothing about other events is guessed, so anything that isn't a call is listed as
// unread rather than dropped (texts get read in #25, against their first real delivery).
import type { StoredDelivery } from "@/lib/callsling";

export type Field = [path: string, value: unknown];

export type Message = {
  // One per CallSling call: CallSling may send the same call more than once.
  key: string;
  channel: "call";
  direction: string | null;
  callerNumber: string | null;
  trackingNumber: string | null;
  // CallSling's Unix `timestamp`. Its `call_date` has no timezone, so it is only shown as sent.
  at: Date;
  status: string | null;
  durationSec: number | null;
  recordingUrl: string | null;
  company: { id: string; name: string };
  campaign: { id: string; name: string };
  deliveryId: string;
  fields: Field[];
  // The call's other deliveries, newest first, so none is hidden by showing the call once.
  earlier: { deliveryId: string; receivedAt: Date; fields: Field[] }[];
};

export type UnreadDelivery = {
  deliveryId: string;
  receivedAt: Date;
  event: string | null;
  reason: string;
  fields: Field[];
};

export function toMessages(deliveries: StoredDelivery[]): {
  messages: Message[];
  unread: UnreadDelivery[];
} {
  const byCall = new Map<string, { message: Message; receivedAt: string }[]>();
  const unread: UnreadDelivery[] = [];

  for (const delivery of deliveries) {
    const read = readDelivery(delivery);
    if ("reason" in read) {
      unread.push(read);
      continue;
    }
    const sent = byCall.get(read.key) ?? [];
    sent.push({ message: read, receivedAt: delivery.received_at });
    byCall.set(read.key, sent);
  }

  // The latest delivery of each call is the one shown; the rest stay in its details.
  const messages = [...byCall.values()]
    .map((sent) => {
      const [latest, ...rest] = sent.sort((a, b) => newerFirst(a.receivedAt, b.receivedAt));
      return {
        ...latest!.message,
        earlier: rest.map(({ message, receivedAt }) => ({
          deliveryId: message.deliveryId,
          receivedAt: new Date(receivedAt),
          fields: message.fields,
        })),
      };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  unread.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  return { messages, unread };
}

// Postgres keeps microseconds that a Date drops, so equal milliseconds fall back to the text,
// which sorts the same way for one timezone.
function newerFirst(a: string, b: string): number {
  const byTime = (Date.parse(b) || 0) - (Date.parse(a) || 0);
  return byTime !== 0 ? byTime : b.localeCompare(a);
}

function readDelivery(delivery: StoredDelivery): Message | UnreadDelivery {
  const payload = delivery.payload;
  const unread = (reason: string, event: string | null = null): UnreadDelivery => ({
    deliveryId: delivery.id,
    receivedAt: new Date(delivery.received_at),
    event,
    reason,
    fields: isObject(payload) ? flatten(payload) : [["body", delivery.body]],
  });

  if (!isObject(payload)) return unread("Not JSON");
  const event = text(payload["event"]);
  const call = payload["call"];
  if (!isObject(call)) return unread("Not a call", event);

  const callId = idOf(call["call_id"]);
  const company = named(call["company"], "company");
  const campaign = named(call["campaign"], "campaign");
  if (!callId) return unread("No call id", event);
  if (!company || !campaign) return unread("No company or campaign", event);

  // A timestamp a Date can't hold falls back to when the delivery arrived.
  const sent = new Date(Number(payload["timestamp"]) * 1000);
  const at = sent.getTime() > 0 ? sent : new Date(delivery.received_at);

  return {
    key: `call:${callId}`,
    channel: "call",
    direction: text(call["direction"]),
    callerNumber: text(call["caller_phone_number"]),
    trackingNumber: text(call["tracking_phone_number"]),
    at,
    status: text(call["call_status"]),
    durationSec: seconds(call["call_duration"]),
    recordingUrl: text(call["recording_url"]),
    company,
    campaign,
    deliveryId: delivery.id,
    fields: flatten(payload),
    earlier: [],
  };
}

export type CompanyGroup = {
  id: string;
  name: string;
  count: number;
  campaigns: { id: string; name: string; count: number }[];
};

// The sidebar: each CallSling company with its campaigns under it ("the view is like per
// client", Stefan, 2026-10-17), alphabetical.
export function byCompany(messages: Message[]): CompanyGroup[] {
  const companies = new Map<string, CompanyGroup>();
  for (const { company, campaign } of messages) {
    let group = companies.get(company.id);
    if (!group) {
      group = { id: company.id, name: company.name, count: 0, campaigns: [] };
      companies.set(company.id, group);
    }
    group.count++;
    let entry = group.campaigns.find((c) => c.id === campaign.id);
    if (!entry) {
      entry = { id: campaign.id, name: campaign.name, count: 0 };
      group.campaigns.push(entry);
    }
    entry.count++;
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const groups = [...companies.values()].sort(byName);
  for (const group of groups) group.campaigns.sort(byName);
  return groups;
}

// Central, matching the Clients' Texas hours (#14, story 21).
const central = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatCentral(date: Date): string {
  return Number.isNaN(date.getTime()) ? "" : central.format(date);
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function flatten(value: Record<string, unknown>, prefix = ""): Field[] {
  return Object.entries(value).flatMap(([key, inner]): Field[] => {
    const path = prefix ? `${prefix}.${key}` : key;
    return isObject(inner) && Object.keys(inner).length > 0
      ? flatten(inner, path)
      : [[path, inner]];
  });
}

function named(value: unknown, kind: "company" | "campaign"): { id: string; name: string } | null {
  if (!isObject(value)) return null;
  const id = idOf(value[`${kind}_id`]);
  const name = text(value[`${kind}_name`]);
  return id && name ? { id, name } : null;
}

function idOf(value: unknown): string | null {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? String(value).trim()
    : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function seconds(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
