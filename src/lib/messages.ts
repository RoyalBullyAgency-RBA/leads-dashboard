// CallSling deliveries read as Messages (#23), worked out when the page reads them: the stored
// delivery stays the record, exactly as received. Written against the real `user.call` delivery of
// 2026-10-17; nothing about other events is guessed, so anything that isn't a call is listed as
// unread rather than dropped (texts get read in #25, against their first real delivery).
//
// A call also comes from the rows of Call Reports imports (#40, #43), keyed by the same call ID, so
// a call the webhook delivered and a CSV listed is one Message. Each version of the call has an
// origin: a delivery, dated when it was received, or an imported row, dated when its import was
// uploaded. The newest version is shown and the rest stay in its details.
import {
  CALL_REPORTS_COLUMNS,
  type CallSlingImport,
  type CallSlingImportRow,
  type StoredDelivery,
} from "@/lib/callsling";
import type { CallSlingCompany } from "@/lib/clients";
import {
  idOf,
  isObject,
  named,
  readCallIdentity,
  text,
} from "../../supabase/functions/_shared/callsling-call";
import {
  campaignByName,
  newestFirst,
  type VersionStamp,
} from "../../supabase/functions/_shared/callsling-import";

export { newerFirst } from "../../supabase/functions/_shared/callsling-import";

export type Field = [path: string, value: unknown];

// Where a version of a call came from.
export type Origin =
  | { kind: "webhook"; deliveryId: string; receivedAt: Date }
  | { kind: "import"; importId: string; fileName: string; uploadedAt: Date; line: number };

// One account of a call. Identical rows from several imports are one version, naming each import
// that had it, the newest first.
export type Version = {
  origins: Origin[];
  fields: Field[];
};

// What the imports add: every import, live or removed, and their rows. A removed import's rows
// don't count. The companies table finds each row's campaign by its name.
export type Imported = {
  imports: CallSlingImport[];
  rows: CallSlingImportRow[];
  companies: CallSlingCompany[];
};

export type Message = {
  // One per CallSling call: CallSling may send the same call more than once, and an import may
  // hold it too.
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
  // The shown version's delivery; null when an imported row is shown.
  deliveryId: string | null;
  // Where the shown version came from.
  origins: Origin[];
  fields: Field[];
  // The call's other versions, newest first, so none is hidden by showing the call once.
  earlier: Version[];
};

export type UnreadDelivery = {
  deliveryId: string;
  receivedAt: Date;
  event: string | null;
  reason: string;
  fields: Field[];
};

// A version of a call, read as the Message it would show. Its stamp is when it came: the
// delivery's arrival (line 0), or its newest import's upload and that row's line.
type Candidate = VersionStamp & { message: Message };

export function toMessages(
  deliveries: StoredDelivery[],
  imported?: Imported,
): {
  messages: Message[];
  unread: UnreadDelivery[];
} {
  const byCall = new Map<string, Candidate[]>();
  const unread: UnreadDelivery[] = [];
  const add = (candidate: Candidate) => {
    const versions = byCall.get(candidate.message.key) ?? [];
    versions.push(candidate);
    byCall.set(candidate.message.key, versions);
  };

  for (const delivery of deliveries) {
    const read = readDelivery(delivery);
    if ("reason" in read) unread.push(read);
    else add({ message: read, stamp: delivery.received_at, line: 0 });
  }
  if (imported) importedVersions(imported).forEach(add);

  // The newest version of each call is the one shown; the rest stay in its details. What a CSV
  // can't carry comes from the call's newest webhook version when it has one: the direction, the
  // tracking number ID (and so its Source label), and the campaign by its ID (and so its Client),
  // which a CSV only names, perhaps a name two campaigns share.
  const messages = [...byCall.values()]
    .map((versions): Message => {
      const [latest, ...rest] = versions.sort(newestFirst);
      const webhook = versions.find((v) => v.message.deliveryId !== null)?.message;
      return {
        ...latest!.message,
        direction: latest!.message.direction ?? webhook?.direction ?? null,
        trackingNumberId: latest!.message.trackingNumberId ?? webhook?.trackingNumberId ?? null,
        company: webhook?.company ?? latest!.message.company,
        campaign: webhook?.campaign ?? latest!.message.campaign,
        earlier: rest.map(({ message }): Version => ({
          origins: message.origins,
          fields: message.fields,
        })),
      };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  unread.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  return { messages, unread };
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
  // The same reading the import's count uses, so a call is already here only if it shows.
  const identity = readCallIdentity(payload);
  const read = readCallFields(delivery);
  const call = payload["call"];
  if ("reason" in identity || !read || !isObject(call)) {
    return unread("reason" in identity ? identity.reason : "Not a call", event);
  }
  const { callId, company, campaign } = identity;

  return {
    key: `call:${callId}`,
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
    origins: [
      { kind: "webhook", deliveryId: delivery.id, receivedAt: new Date(delivery.received_at) },
    ],
    fields: flatten(payload),
    earlier: [],
  };
}

// Each live import's rows as versions of their calls. Rows of one call that agree in every column
// are one version, dated by the newest upload that had it and naming each upload, newest first.
function importedVersions({ imports, rows, companies }: Imported): Candidate[] {
  const live = new Map(imports.filter((i) => !i.removed_at).map((i) => [i.id, i]));
  const byCampaignName = campaignByName(companies, (c) => c.campaign_name);
  const versions = new Map<string, Candidate>();
  const stampOf = new Map<Origin, VersionStamp>();
  for (const stored of rows) {
    const upload = live.get(stored.import_id);
    if (!upload) continue;
    const origin: Origin = {
      kind: "import",
      importId: upload.id,
      fileName: upload.file_name,
      uploadedAt: new Date(upload.uploaded_at),
      line: stored.line,
    };
    const stamp: VersionStamp = { stamp: upload.uploaded_at, line: stored.line };
    stampOf.set(origin, stamp);
    const same = `${stored.call_id}\n${JSON.stringify(columnsOf(stored.row))}`;
    const held = versions.get(same);
    if (!held) {
      versions.set(same, {
        ...stamp,
        message: readImportedRow(stored, origin, byCampaignName),
      });
      continue;
    }
    held.message.origins.push(origin);
    if (newestFirst(stamp, held) < 0) Object.assign(held, stamp);
  }
  for (const { message } of versions.values()) {
    message.origins.sort((a, b) => newestFirst(stampOf.get(a)!, stampOf.get(b)!));
  }
  return [...versions.values()];
}

// A Call Reports row as a Message. The CSV has no direction and no tracking number ID: a webhook
// version of the call gives them, and otherwise the routing finds the number's Source label by
// the number itself. Its Source column is kept in the fields but not used (Stefan, #40). Its
// "Company" is the campaign's name: a name the companies table doesn't have, or that two
// of its campaigns share, waits in Unassigned under that name.
function readImportedRow(
  stored: CallSlingImportRow,
  origin: Origin,
  byCampaignName: (name: string) => CallSlingCompany | undefined,
): Message {
  const column = (name: string) => text(stored.row[name]);
  const campaignName = column("Company") ?? "";
  const link = byCampaignName(campaignName);
  const unknown = { id: `campaign-name:${campaignName}`, name: campaignName };
  return {
    key: `call:${stored.call_id}`,
    channel: "call",
    direction: null,
    callerNumber: e164(column("Caller Number")),
    trackingNumber: e164(column("Tracking Number")),
    trackingNumberId: null,
    at: new Date(stored.called_at),
    status: column("Call Status"),
    durationSec: seconds(stored.row["Duration"]),
    recordingUrl: column("Recording"),
    company: link ? { id: link.company_id ?? "", name: link.company_name } : unknown,
    campaign: link ? { id: link.campaign_id, name: link.campaign_name } : unknown,
    deliveryId: null,
    origins: [origin],
    fields: columnsOf(stored.row),
    earlier: [],
  };
}

// The row's columns in the export's order, then any others it holds.
function columnsOf(row: Record<string, string>): Field[] {
  const known: readonly string[] = CALL_REPORTS_COLUMNS;
  return [
    ...CALL_REPORTS_COLUMNS.filter((c) => c in row).map((c): Field => [c, row[c]]),
    ...Object.entries(row).filter(([c]) => !known.includes(c)),
  ];
}

// A US number as the webhook gives it, +1 and ten digits: the CSV writes (555) 010-0301, a few
// with a leading 1. Anything else is kept as given.
export function e164(number: string | null): string | null {
  if (!number) return null;
  const digits = number.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return number;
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

function seconds(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}
