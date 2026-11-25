// The API doesn't return texts the Client sends; only the webhook has them.
import type { StoredApiRow, StoredDelivery } from "@/lib/callsling";
import type { CapturedChannel } from "@/lib/channels";

export type Field = [path: string, value: unknown];

export type Feed = "webhook" | "history" | "sync";

export const FEEDS: Feed[] = ["webhook", "history", "sync"];

export type Version = { recordId: string; feed: Feed; at: Date; fields: Field[] };

export type Message = {
  key: string;
  channel: CapturedChannel;
  // CallSling's API names no direction for a call, and Incoming for every text.
  direction: string | null;
  callerNumber: string | null;
  trackingNumber: string | null;
  trackingNumberId: string | null;
  // API times carry no zone and are read in their campaign's.
  at: Date;
  status: string | null;
  durationSec: number | null;
  recordingUrl: string | null;
  body: string | null;
  company: { id: string; name: string } | null;
  campaign: { id: string; name: string } | null;
  // The API wins: it matches CallSling's portal.
  shown: Version;
  others: Version[];
};

export type UnreadDelivery = {
  deliveryId: string;
  receivedAt: Date;
  event: string | null;
  reason: string;
  fields: Field[];
};

export type CallLookups = {
  companyOfNumber: (trackingNumberId: string) => { id: string; name: string } | null;
  company: (companyId: string) => { id: string; name: string };
};

const NO_LOOKUPS: CallLookups = {
  companyOfNumber: () => null,
  company: (id) => ({ id, name: `Company ${id}` }),
};

export const DEFAULT_ZONE = "US/Central";

export function toMessages(
  deliveries: StoredDelivery[],
  apiRows: StoredApiRow[] = [],
  lookups: CallLookups = NO_LOOKUPS,
): {
  messages: Message[];
  unread: UnreadDelivery[];
} {
  const webhook = new Map<string, { read: Read; receivedAt: string }[]>();
  const unread: UnreadDelivery[] = [];

  for (const delivery of deliveries) {
    const read = readDelivery(delivery);
    if ("reason" in read) {
      unread.push(read);
      continue;
    }
    const sent = webhook.get(read.key) ?? [];
    sent.push({ read, receivedAt: delivery.received_at });
    webhook.set(read.key, sent);
  }

  const campaigns = campaignsOf(apiRows);
  const api = new Map<string, { read: Read; row: StoredApiRow }[]>();
  for (const row of apiRows) {
    if (row.kind !== "call" && row.kind !== "text") continue;
    const read = row.kind === "call" ? readApiCall(row, campaigns) : readApiText(row, campaigns);
    if ("reason" in read) {
      unread.push(read);
      continue;
    }
    const reads = api.get(read.key) ?? [];
    reads.push({ read, row });
    api.set(read.key, reads);
  }

  const messages = [...new Set([...api.keys(), ...webhook.keys()])]
    .map((key): Message => {
      const sent = (webhook.get(key) ?? []).sort((a, b) => newerFirst(a.receivedAt, b.receivedAt));
      const reads = (api.get(key) ?? []).sort((a, b) => newerRead(a.row, b.row));
      const [shown, ...rest] = [...reads.map((r) => r.read), ...sent.map((s) => s.read)];
      const delivered = sent[0]?.read;
      // The webhook's timestamp is exact.
      const trackingNumberId = shown!.trackingNumberId ?? delivered?.trackingNumberId ?? null;
      const company =
        delivered?.message.company ??
        (trackingNumberId ? lookups.companyOfNumber(trackingNumberId) : null) ??
        (shown!.companyId ? lookups.company(shown!.companyId) : null);
      return {
        ...shown!.message,
        trackingNumberId,
        trackingNumber: shown!.message.trackingNumber ?? delivered?.message.trackingNumber ?? null,
        // The webhook's direction wins: an API text's type says Incoming whichever way it went.
        direction: delivered?.message.direction ?? shown!.message.direction ?? null,
        at: delivered?.message.at ?? shown!.message.at,
        company,
        campaign: delivered?.message.campaign ?? shown!.message.campaign,
        shown: shown!.version,
        others: rest.map((r) => r.version).sort((a, b) => b.at.getTime() - a.at.getTime()),
      };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  unread.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  return { messages, unread };
}

export type Direction = "inbound" | "outbound";

export function directionOf(message: Pick<Message, "direction">): Direction {
  return message.direction?.toLowerCase() === "outbound" ? "outbound" : "inbound";
}

export function feedsOf(message: Message): Feed[] {
  const feeds = new Set([message.shown.feed, ...message.others.map((v) => v.feed)]);
  return FEEDS.filter((feed) => feeds.has(feed));
}

export type FeedCount = { calls: number; texts: number };

export function feedCounts(messages: Message[]): Record<Feed, FeedCount> {
  const counts: Record<Feed, FeedCount> = {
    webhook: { calls: 0, texts: 0 },
    history: { calls: 0, texts: 0 },
    sync: { calls: 0, texts: 0 },
  };
  for (const message of messages)
    for (const feed of feedsOf(message))
      counts[feed][message.channel === "text" ? "texts" : "calls"]++;
  return counts;
}

// Postgres keeps microseconds that a Date drops, so equal milliseconds fall back to the text,
// which sorts the same way for one timezone.
export function newerFirst(a: string, b: string): number {
  const byTime = (Date.parse(b) || 0) - (Date.parse(a) || 0);
  return byTime !== 0 ? byTime : b.localeCompare(a);
}

function newerRead(a: StoredApiRow, b: StoredApiRow): number {
  return newerFirst(a.read_at, b.read_at) || newerFirst(a.stored_at, b.stored_at);
}

export type CallFields = {
  callKey: string | null;
  at: Date;
  company: { id: string; name: string } | null;
  campaign: { id: string; name: string } | null;
  trackingNumberId: string | null;
  trackingNumber: string | null;
  direction: string | null;
  callerNumber: string | null;
};

export function readCallFields(delivery: StoredDelivery): CallFields | null {
  const payload = delivery.payload;
  if (!isObject(payload)) return null;
  const call = payload["call"];
  if (!isObject(call)) return null;

  const callId = idOf(call["call_id"]);
  const sent = new Date(Number(payload["timestamp"]) * 1000);
  return {
    callKey: callId ? `call:${callId}` : null,
    at: sent.getTime() > 0 ? sent : new Date(delivery.received_at),
    company: named(call["company"], "company"),
    campaign: named(call["campaign"], "campaign"),
    trackingNumberId: idOf(call["tracking_number_id"]),
    trackingNumber: text(call["tracking_phone_number"]),
    direction: text(call["direction"]),
    callerNumber: text(call["caller_phone_number"]),
  };
}

type Read = {
  key: string;
  trackingNumberId: string | null;
  companyId: string | null;
  version: Version;
  message: Omit<Message, "shown" | "others" | "trackingNumberId">;
};

function readDelivery(delivery: StoredDelivery): Read | UnreadDelivery {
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
  if (event === "user.text" && isObject(payload["text"])) return readDeliveredText(delivery);
  const read = readCallFields(delivery);
  const call = payload["call"];
  if (!read || !isObject(call)) return unread("Not a call", event);

  const { callKey, company, campaign } = read;
  if (!callKey) return unread("No call id", event);
  if (!company || !campaign) return unread("No company or campaign", event);

  return {
    key: callKey,
    trackingNumberId: read.trackingNumberId,
    companyId: null,
    version: {
      recordId: delivery.id,
      feed: "webhook",
      at: new Date(delivery.received_at),
      fields: flatten(payload),
    },
    message: {
      key: callKey,
      channel: "call",
      direction: read.direction,
      callerNumber: read.callerNumber,
      trackingNumber: read.trackingNumber,
      at: read.at,
      status: text(call["call_status"]),
      durationSec: seconds(call["call_duration"]),
      recordingUrl: text(call["recording_url"]),
      body: null,
      company,
      campaign,
    },
  };
}

// `sms_id` is the API's `text_id`; the delivery's own `text_id` is null, and it names no company.
function readDeliveredText(delivery: StoredDelivery): Read | UnreadDelivery {
  const payload = delivery.payload as Record<string, unknown>;
  const sms = payload["text"] as Record<string, unknown>;
  const textId = idOf(sms["sms_id"]) ?? idOf(sms["text_id"]);
  if (!textId)
    return {
      deliveryId: delivery.id,
      receivedAt: new Date(delivery.received_at),
      event: "user.text",
      reason: "No text id",
      fields: flatten(payload),
    };
  const sent = new Date(Number(payload["timestamp"]) * 1000);
  const key = `text:${textId}`;
  return {
    key,
    trackingNumberId: idOf(sms["tracking_number_id"]),
    companyId: null,
    version: {
      recordId: delivery.id,
      feed: "webhook",
      at: new Date(delivery.received_at),
      fields: flatten(payload),
    },
    message: {
      key,
      channel: "text",
      direction: text(sms["direction"]),
      callerNumber: text(sms["sender_phone_number"]),
      trackingNumber: text(sms["tracking_phone_number"]),
      at: sent.getTime() > 0 ? sent : new Date(delivery.received_at),
      status: null,
      durationSec: null,
      recordingUrl: null,
      body: typeof sms["text_body"] === "string" ? sms["text_body"] : null,
      company: null,
      campaign: null,
    },
  };
}

function readApiCall(row: StoredApiRow, campaigns: Campaigns): Read | UnreadDelivery {
  const call = row.payload;
  const readAt = new Date(row.read_at);
  const callId = isObject(call) ? idOf(call["call_id"]) : null;
  if (!isObject(call) || !callId) {
    return {
      deliveryId: row.id,
      receivedAt: readAt,
      event: "API call",
      reason: isObject(call) ? "No call id" : "Not a call",
      fields: isObject(call) ? flatten(call) : [["row", row.body]],
    };
  }
  const trackingNumberId = idOf(call["tracking_number_id"]);
  const campaign = trackingNumberId ? campaigns.byNumber.get(trackingNumberId) : undefined;
  const callDate = text(call["call_date"]);
  const key = `call:${callId}`;
  return {
    key,
    trackingNumberId,
    companyId: null,
    version: { recordId: row.id, feed: row.feed, at: readAt, fields: flatten(call) },
    message: {
      key,
      channel: "call",
      direction: text(call["direction"]),
      callerNumber: text(call["caller_phone_number"]),
      trackingNumber: text(call["tracking_phone_number"]),
      at: (callDate && wallTimeIn(callDate, campaign?.timeZone ?? DEFAULT_ZONE)) || readAt,
      status: text(call["call_status"]),
      durationSec: seconds(call["call_duration"]),
      recordingUrl: text(call["recording_url"]),
      body: null,
      company: null,
      campaign: campaign ? { id: campaign.id, name: campaign.name } : null,
    },
  };
}

function readApiText(row: StoredApiRow, campaigns: Campaigns): Read | UnreadDelivery {
  const sms = row.payload;
  const readAt = new Date(row.read_at);
  const textId = isObject(sms) ? idOf(sms["text_id"]) : null;
  if (!isObject(sms) || !textId) {
    return {
      deliveryId: row.id,
      receivedAt: readAt,
      event: "API text",
      reason: isObject(sms) ? "No text id" : "Not a text",
      fields: isObject(sms) ? flatten(sms) : [["row", row.body]],
    };
  }
  const trackingNumberId = idOf(sms["tracking_number_id"]);
  const campaignId = someId(sms["campaign_id"]);
  const campaign =
    (campaignId ? campaigns.byId.get(campaignId) : undefined) ??
    (trackingNumberId ? campaigns.byNumber.get(trackingNumberId) : undefined);
  const textDate = text(sms["text_date"]);
  const key = `text:${textId}`;
  return {
    key,
    trackingNumberId,
    companyId: someId(sms["company_id"]),
    version: { recordId: row.id, feed: row.feed, at: readAt, fields: flatten(sms) },
    message: {
      key,
      channel: "text",
      direction: text(sms["text_type"]),
      callerNumber: text(sms["sender_phone_number"]),
      trackingNumber: text(sms["tracking_phone_number"]),
      at: (textDate && wallTimeIn(textDate, campaign?.timeZone ?? DEFAULT_ZONE)) || readAt,
      status: null,
      durationSec: null,
      recordingUrl: null,
      body: typeof sms["text_body"] === "string" ? sms["text_body"] : null,
      company: null,
      campaign: campaign ? { id: campaign.id, name: campaign.name } : null,
    },
  };
}

type Campaign = { id: string; name: string; timeZone: string | null };
type Campaigns = { byId: Map<string, Campaign>; byNumber: Map<string, Campaign> };

function newestOf(apiRows: StoredApiRow[], kind: StoredApiRow["kind"]) {
  const rows = new Map<string, Record<string, unknown>>();
  const held = new Map<string, StoredApiRow>();
  for (const row of apiRows) {
    if (row.kind !== kind || !row.callsling_id || !isObject(row.payload)) continue;
    const before = held.get(row.callsling_id);
    if (before && newerRead(before, row) <= 0) continue;
    held.set(row.callsling_id, row);
    rows.set(row.callsling_id, row.payload);
  }
  return rows;
}

export type TrackingNumber = {
  trackingNumberId: string;
  phoneNumber: string;
  companyId: string | null;
  campaign: { id: string; name: string } | null;
  status: "active" | "inactive" | null;
};

export function trackingNumbersOf(apiRows: StoredApiRow[]): TrackingNumber[] {
  const { byId } = campaignsOf(apiRows);
  return [...newestOf(apiRows, "tracking_number")].flatMap(([trackingNumberId, number]) => {
    const phoneNumber = text(number["tracking_phone_number"]);
    if (!phoneNumber) return [];
    const campaignId = someId(number["campaign_id"]);
    const campaign = campaignId
      ? (byId.get(campaignId) ?? { id: campaignId, name: `Campaign ${campaignId}` })
      : null;
    const status = text(number["number_status"])?.toLowerCase();
    return [
      {
        trackingNumberId,
        phoneNumber,
        companyId: someId(number["company_id"]),
        campaign: campaign && { id: campaign.id, name: campaign.name },
        status: status === "active" || status === "inactive" ? status : null,
      },
    ];
  });
}

function campaignsOf(apiRows: StoredApiRow[]): Campaigns {
  const byId = new Map<string, Campaign>();
  for (const [campaignId, campaign] of newestOf(apiRows, "campaign")) {
    byId.set(campaignId, {
      id: campaignId,
      name: text(campaign["campaign_name"]) ?? `Campaign ${campaignId}`,
      timeZone: text(campaign["time_zone"]),
    });
  }
  const byNumber = new Map<string, Campaign>();
  for (const [numberId, number] of newestOf(apiRows, "tracking_number")) {
    const campaignId = idOf(number["campaign_id"]);
    const campaign = campaignId ? byId.get(campaignId) : undefined;
    if (campaign) byNumber.set(numberId, campaign);
  }
  return { byId, byNumber };
}

export function wallTimeIn(wall: string, zone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(wall.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, s);
  // The zone's offset at a first guess, then at the corrected moment, which settles a time near a
  // daylight-saving change.
  let at = asUtc;
  for (let i = 0; i < 2; i++) at = asUtc - offsetOf(zone, at);
  return new Date(at);
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

function offsetOf(zone: string, at: number): number {
  let format = zoneFormats.get(zone);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
    } catch {
      return offsetOf(DEFAULT_ZONE, at);
    }
    zoneFormats.set(zone, format);
  }
  const parts = format.formatToParts(new Date(at));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return wall - Math.floor(at / 1000) * 1000;
}

export const FEED_LABEL: Record<Feed, string> = {
  webhook: "CallSling's webhook",
  history: "CallSling's API, history copy",
  sync: "CallSling's API, 15-minute sync",
};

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

export function statusLabel(status: string | null): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
}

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

// CallSling's 0 means none.
function someId(value: unknown): string | null {
  const id = idOf(value);
  return id && id !== "0" ? id : null;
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
