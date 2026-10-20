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
  // CallSling's ID for the tracking number, which a Source label is given to (#27).
  trackingNumberId: string | null;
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
export function newerFirst(a: string, b: string): number {
  const byTime = (Date.parse(b) || 0) - (Date.parse(a) || 0);
  return byTime !== 0 ? byTime : b.localeCompare(a);
}

// What a call delivery names, read as far as it goes. A delivery that can't be read as a Message
// may still name its company, campaign and tracking number, and the CallSling page finds them
// there too (review of #27, 2026-10-18). null for a delivery that isn't a call.
export type CallFields = {
  // null when the delivery has no call ID.
  callKey: string | null;
  at: Date;
  company: { id: string; name: string } | null;
  campaign: { id: string; name: string } | null;
  trackingNumberId: string | null;
  trackingNumber: string | null;
};

export function readCallFields(delivery: StoredDelivery): CallFields | null {
  const payload = delivery.payload;
  if (!isObject(payload)) return null;
  const call = payload["call"];
  if (!isObject(call)) return null;

  const callId = idOf(call["call_id"]);
  // A timestamp a Date can't hold falls back to when the delivery arrived.
  const sent = new Date(Number(payload["timestamp"]) * 1000);
  return {
    callKey: callId ? `call:${callId}` : null,
    at: sent.getTime() > 0 ? sent : new Date(delivery.received_at),
    company: named(call["company"], "company"),
    campaign: named(call["campaign"], "campaign"),
    trackingNumberId: idOf(call["tracking_number_id"]),
    trackingNumber: text(call["tracking_phone_number"]),
  };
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
  const read = readCallFields(delivery);
  const call = payload["call"];
  if (!read || !isObject(call)) return unread("Not a call", event);

  const { callKey, company, campaign } = read;
  if (!callKey) return unread("No call id", event);
  if (!company || !campaign) return unread("No company or campaign", event);

  return {
    key: callKey,
    channel: "call",
    direction: text(call["direction"]),
    callerNumber: text(call["caller_phone_number"]),
    trackingNumber: read.trackingNumber,
    trackingNumberId: read.trackingNumberId,
    at: read.at,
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

// CallSling's own word, as a sentence: "no-answer" reads "No-answer".
export function statusLabel(status: string | null): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
}

// A US number as people write it, (972) 555-0100; anything else as stored.
export function formatPhone(e164: string | null): string {
  if (!e164) return "No number";
  const digits = e164.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : e164;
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
