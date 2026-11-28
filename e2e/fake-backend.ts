// Every Supabase request is answered here; nothing reaches the live backend.
import type { Page, Route } from "@playwright/test";
import { z } from "zod";
import { defined } from "../src/test/defined";
import { FAKE_PROJECT_REF, FAKE_SUPABASE_URL } from "./fake-project";

export type FakeDelivery = {
  id: string;
  received_at: string;
  content_type: string;
  body: string;
  payload: unknown;
};

export type FakeClient = {
  id: string;
  name: string;
  flag: string | null;
  active: boolean;
  trade: string | null;
  service_area: string | null;
  owner_name: string | null;
  created_at: string;
  jobs_crm: string | null;
  jobs_intake: "API" | "manual export" | "unknown";
  jobs_access: "none" | "asked" | "have access";
};

export type FakeJobsCrmKey = {
  client_id: string;
  key: string;
  set_at: string;
  set_by: string | null;
};

export type FakeCompany = {
  company_id: string;
  company_name: string;
  campaign_id: string | null;
  campaign_name: string | null;
  client_id: string | null;
};

export type FakeNumber = {
  tracking_number_id: string;
  phone_number: string;
  company_id?: string | null;
  source: string | null;
};

export type FakeApiRow = {
  id: string;
  kind: "call" | "text" | "tracking_number" | "company" | "campaign";
  callsling_id: string | null;
  feed: "history" | "sync";
  read_at: string;
  stored_at: string;
  body: string;
  payload: unknown;
};

export function fakeApiRow(
  id: string,
  kind: FakeApiRow["kind"],
  callslingId: string,
  payload: Record<string, unknown>,
  feed: FakeApiRow["feed"] = "history",
  readAt = "2026-10-20T18:08:49Z",
): FakeApiRow {
  return {
    id,
    kind,
    callsling_id: callslingId,
    feed,
    read_at: readAt,
    stored_at: "2026-10-22T12:00:00Z",
    body: JSON.stringify(payload),
    payload,
  };
}

export type FakeSync = {
  last_run_started_at: string | null;
  last_run_ended_at: string | null;
  last_run_outcome: "done" | "out-of-time" | "waiting" | "rate-limited" | "failed" | null;
  last_run_message: string | null;
};

export type FakeRecording = {
  call_id: string;
  stored_at: string | null;
  last_error: string | null;
  attempts: number;
  last_tried_at: string | null;
  gone_at?: string | null;
};

export function keptRecording(callId: string): FakeRecording {
  return {
    call_id: callId,
    stored_at: "2026-10-22T20:05:00Z",
    last_error: null,
    attempts: 1,
    last_tried_at: "2026-10-22T20:05:00Z",
  };
}

// One second of silence as an 8 kHz 16-bit mono WAV, the format of CallSling's recordings.
function silentWav(seconds = 1): Buffer {
  const rate = 8000;
  const data = rate * 2 * seconds;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(data, 40);
  return wav;
}

export type FakeContact = {
  id?: string;
  client_id: string;
  kind: "facade_email" | "own_email" | "own_phone";
  value: string;
  forwards_to: string[];
  status: "confirmed" | "unconfirmed";
  origin: "server read" | "app";
  origin_date: string;
};

export type FakeConfigChange = {
  id: number;
  client_id: string | null;
  table_name: string;
  row_id: string | null;
  field: string | null;
  change: "added" | "changed" | "removed" | "server read";
  before: string | null;
  after: string | null;
  changed_by: string | null;
  changed_at: string;
};

export type FakeRingTo = {
  tracking_number_id: string;
  ring_to: string | null;
};

const RING_TOS_BY_CLIENT = "facade_phone_ring_tos_by_client";

function ringTosByClient(tables: FakeTables): Row[] {
  return tables.callsling_numbers.flatMap((n) => {
    const clientId = tables.callsling_companies.find(
      (c) => c.company_id === n.company_id,
    )?.client_id;
    if ((clientId ?? "") === "") return [];
    const ringTo = tables.facade_phone_ring_tos.find(
      (r) => r.tracking_number_id === n.tracking_number_id,
    );
    return [
      {
        tracking_number_id: n.tracking_number_id,
        client_id: clientId,
        phone_number: n.phone_number,
        ring_to: ringTo?.ring_to ?? null,
      },
    ];
  });
}
export type FakeDomain = {
  id: string;
  client_id: string;
  name: string;
  role: "client_site" | "facade_domain" | "both";
  owner: FakeParty | null;
  owner_company: string | null;
  dns_control: FakeParty | null;
  dns_company: string | null;
  mail_host: FakeParty | null;
  mail_company: string | null;
};
type FakeParty = "royal_bully" | "client" | "other";

export type FakeGlobalSettings = {
  forward_to: string[];
  origin: "server read";
  origin_date: string;
};

export type FakeRecipient = {
  id: string;
  client_id: string | null;
  name: string;
  how: "email" | "text";
  address: string;
  channels: string[];
  switched_on: boolean;
  created_at: string;
};

export type FakeGlobalRecipientOff = { client_id: string; recipient_id: string };

export type FakeHealth = {
  system: string;
  key: string;
  status: "ok" | "failed" | "warn" | "info" | "not-reached";
  checked_at: string;
  failing_since: string | null;
  message: string | null;
  retry_at: string | null;
};

export type FakeHealthChange = {
  id: number;
  system: string;
  key: string;
  from_status: FakeHealth["status"] | null;
  to_status: FakeHealth["status"];
  changed_at: string;
  message: string | null;
};

type Row = Record<string, unknown>;
const RowSchema = z.record(z.string(), z.unknown());
const Channels = z.array(z.string());

// The rows a write sends: one object, or an array of them.
function rowsIn(body: unknown): Row[] {
  return z.array(RowSchema).parse(Array.isArray(body) ? body : [body]);
}

// The text Postgres compares and logs for a column's value. No column here holds an object.
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

const isNull = (value: unknown) => value === null || value === undefined;
const textOrNull = (value: unknown) => (isNull(value) ? null : textOf(value));

// A table's own rows, so a write to them changes the table.
function tableRows(tables: FakeTables, table: string): Row[] | undefined {
  return Object.entries(tables).find(([name]) => name === table)?.[1];
}

export type FakeTables = {
  callsling_deliveries: FakeDelivery[];
  clients: FakeClient[];
  callsling_companies: FakeCompany[];
  callsling_numbers: FakeNumber[];
  client_contacts: FakeContact[];
  facade_phone_ring_tos: FakeRingTo[];
  config_changes: FakeConfigChange[];
  client_domains: FakeDomain[];
  global_settings: FakeGlobalSettings[];
  jobs_crm_keys: FakeJobsCrmKey[];
  recipients: FakeRecipient[];
  global_recipients_off: FakeGlobalRecipientOff[];
  callsling_api_rows: FakeApiRow[];
  callsling_sync: FakeSync[];
  callsling_recordings: FakeRecording[];
  health: FakeHealth[];
  health_changes: FakeHealthChange[];
  staff: FakeStaff[];
};

export type FakeStaff = {
  user_id: string;
  email: string;
  added_at: string;
  added_by: string | null;
};

export type FakeWrite = {
  table: string;
  method: "POST" | "PATCH" | "DELETE";
  filters: Record<string, string>;
  body: unknown;
};

export type FakeBackend = {
  tables: FakeTables;
  writes: FakeWrite[];
  holdWrites: () => () => void;
  functions: Record<string, () => { status: number; json: unknown }>;
  functionCalls: string[];
};

export function fakeDelivery(id: string, payload: unknown, receivedAt: string): FakeDelivery {
  return {
    id,
    received_at: receivedAt,
    content_type: "application/json",
    body: JSON.stringify(payload),
    payload,
  };
}

export function fakeCall(
  id: number,
  company: [name: string, id: number],
  campaign: [name: string, id: number],
  call: Record<string, unknown> = {},
) {
  return {
    event: "user.call",
    timestamp: 1792254678 - id * 3600,
    call: {
      call_id: id,
      call_duration: 95,
      caller_phone_number: `+1555010030${String(id)}`,
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Inbound",
      tracking_phone_number: `+1555010080${String(id)}`,
      recording_url: null,
      tracking_number_id: 70000 + id,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
      ...call,
    },
  };
}

export const FLYING_COW_CALLSLING: [[name: string, id: number], [name: string, id: number]] = [
  ["Flying Cow Roofing", 43373],
  ["WB Roofing", 13082531],
];

export const CLIENT_IDS = {
  anderson: "c0000000-0000-4000-8000-000000000001",
  art: "c0000000-0000-4000-8000-000000000002",
  drainiacz: "c0000000-0000-4000-8000-000000000003",
  flyingCow: "c0000000-0000-4000-8000-000000000004",
  johns: "c0000000-0000-4000-8000-000000000005",
  mobileMonkeys: "c0000000-0000-4000-8000-000000000006",
  northDallas: "c0000000-0000-4000-8000-000000000007",
  nuSunn: "c0000000-0000-4000-8000-000000000008",
  royalBully: "c0000000-0000-4000-8000-000000000009",
  svi: "c0000000-0000-4000-8000-000000000010",
  trake: "c0000000-0000-4000-8000-000000000011",
  adventureRhyme: "c0000000-0000-4000-8000-000000000012",
  omerta: "c0000000-0000-4000-8000-000000000013",
  theWedge: "c0000000-0000-4000-8000-000000000014",
  trinity: "c0000000-0000-4000-8000-000000000015",
} as const;

const JOBS_CRM_UNKNOWN = { jobs_crm: null, jobs_intake: "unknown", jobs_access: "none" } as const;

const ART_FLAG = "Two CallSling companies with this name ring different phones. One Client or two?";

export function seededClients(): FakeClient[] {
  const client = (id: string, name: string, flag: string | null = null): FakeClient => ({
    id,
    name,
    flag,
    active: true,
    trade: null,
    service_area: null,
    owner_name: null,
    created_at: "2026-10-18T12:00:00Z",
    ...JOBS_CRM_UNKNOWN,
  });
  const ids = CLIENT_IDS;
  return [
    client(ids.anderson, "Anderson Plumbing"),
    client(ids.art, "Art Electric & HVAC", ART_FLAG),
    client(ids.drainiacz, "Drainiacz"),
    client(ids.flyingCow, "Flying Cow Roofing"),
    client(ids.johns, "Johns Roofing"),
    client(ids.mobileMonkeys, "Mobile Monkeys Garage"),
    client(ids.northDallas, "North Dallas Roofing"),
    client(ids.nuSunn, "Nu Sunn"),
    client(ids.royalBully, "RoyalBully Agency"),
    client(ids.svi, "SVI Insurance Group"),
    client(ids.trake, "Trake Construction"),
    client(ids.adventureRhyme, "Adventure Rhyme"),
    client(ids.omerta, "Omerta Tattoo"),
    client(ids.theWedge, "The Wedge"),
    client(ids.trinity, "Trinity Hearing"),
  ];
}

export function seededCompanies(): FakeCompany[] {
  const company = (
    companyId: string,
    companyName: string,
    campaignId: string,
    campaignName: string,
    clientId: string,
  ): FakeCompany => ({
    company_id: companyId,
    company_name: companyName,
    campaign_id: campaignId,
    campaign_name: campaignName,
    client_id: clientId,
  });
  const ids = CLIENT_IDS;
  const [[cowName, cowId], [wbName, wbId]] = FLYING_COW_CALLSLING;
  return [
    company("42140", "Anderson Plumbing", "13080964", "Anderson Plumbing", ids.anderson),
    company("43545", "Art Electric & HVAC", "13082737", "Art Electric & HVAC", ids.art),
    company("43605", "Art Electric & HVAC", "13082801", "Art HVAC", ids.art),
    company("43639", "Drainiacz", "13082853", "Drainiacz", ids.drainiacz),
    company("43637", "Johns Roofing", "13082851", "Johns Roofing", ids.johns),
    company(
      "43260",
      "Mobile Monkeys Garage",
      "13082399",
      "Mobile Monkeys Garage",
      ids.mobileMonkeys,
    ),
    company(
      "42393",
      "North Dallas Roofing",
      "13081252",
      "North Dallas Roofing Camp",
      ids.northDallas,
    ),
    company("43220", "Nu Sunn", "13082339", "Nu Sunn", ids.nuSunn),
    company("36147", "RoyalBully Agency", "13074392", "RoyalBully Agency", ids.royalBully),
    company("43497", "Trake Construction", "13082681", "Trake Construction", ids.trake),
    company(String(cowId), cowName, String(wbId), wbName, ids.flyingCow),
  ];
}

// The real clock would let the made-up calls age out of a 30-day view.
export const E2E_NOW = new Date("2026-10-20T17:00:00Z");

const SIGNED_IN_EMAIL = "stefan@example.com";
export const SIGNED_IN_USER_ID = "00000000-0000-4000-8000-000000000001";

// The database stamps with its own clock, not the browser's fixed now.
export const E2E_CHANGED_AT = new Date("2026-11-04T18:00:00Z");

// The most rows the database returns for one request (Supabase's max rows).
const MAX_ROWS = 1000;

function serverReadHistory(contacts: FakeContact[]): FakeConfigChange[] {
  const reads = new Map<string, FakeContact>();
  for (const c of contacts)
    if (c.origin === "server read") reads.set(`${c.client_id} ${c.origin_date}`, c);
  return [...reads.values()].map((c, i) => ({
    id: i + 1,
    client_id: c.client_id,
    table_name: "client_contacts",
    row_id: null,
    field: null,
    change: "server read",
    before: null,
    after: c.origin_date,
    changed_by: null,
    changed_at: `${c.origin_date}T18:00:00Z`,
  }));
}

const CHANNELS = ["call", "text", "email", "form", "chat"];

function seededRecipients(global: FakeGlobalSettings[]): FakeRecipient[] {
  const read = global[0];
  if (read === undefined) return [];
  return read.forward_to.map((address) => ({
    id: crypto.randomUUID(),
    client_id: null,
    name: "Michael",
    how: "email",
    address,
    channels: [...CHANNELS],
    switched_on: true,
    created_at: `${read.origin_date}T18:00:00Z`,
  }));
}

function recipientText(r: Row): string {
  const on = r["switched_on"] === true ? "on" : "off";
  const channels = Channels.parse(r["channels"]).join(", ");
  return `${String(r["name"])} · ${String(r["how"])} ${String(r["address"])} · ${channels} · ${on}`;
}

function seededRecipientsHistory(recipients: FakeRecipient[]): FakeConfigChange[] {
  return recipients.map((r) => ({
    id: 0,
    client_id: null,
    table_name: "recipients",
    row_id: r.id,
    field: "recipient",
    change: "added",
    before: null,
    after: recipientText(r),
    changed_by: null,
    changed_at: r.created_at,
  }));
}

function logConfigChange(backend: FakeBackend, table: string, before?: Row, after?: Row) {
  const log = backend.tables.config_changes;
  const row = defined(after ?? before);
  const entry = (
    clientId: unknown,
    field: string,
    change: FakeConfigChange["change"],
    from: unknown,
    to: unknown,
  ) =>
    log.push({
      id: Math.max(0, ...log.map((e) => e.id)) + 1,
      client_id: textOrNull(clientId),
      table_name: table,
      row_id: String(
        row["id"] ??
          row["company_id"] ??
          row["tracking_number_id"] ??
          row["recipient_id"] ??
          row["client_id"],
      ),
      field,
      change,
      before: textOrNull(from),
      after: textOrNull(to),
      changed_by: SIGNED_IN_EMAIL,
      changed_at: E2E_CHANGED_AT.toISOString(),
    });
  if (table === "client_contacts") {
    const kind = String(row["kind"]);
    if (!before) entry(row["client_id"], kind, "added", null, row["value"]);
    else if (!after) entry(row["client_id"], kind, "removed", before["value"], null);
    else if (before["value"] !== after["value"])
      entry(row["client_id"], kind, "changed", before["value"], after["value"]);
  }
  if (table === "clients") {
    const logged = (r: Row | undefined, field: string) =>
      field === "active" && r
        ? r["active"] === true
          ? "active"
          : "inactive"
        : (r?.[field] ?? null);
    if (!before) entry(row["id"], "name", "added", null, row["name"]);
    for (const field of CLIENT_LOGGED) {
      if (!before && field === "name") continue;
      const from = before ? logged(before, field) : field === "active" ? "active" : null;
      const to = logged(after, field);
      if (from !== to) entry(row["id"], field, "changed", before ? from : null, to);
    }
    for (const field of JOBS_CRM_LOGGED) {
      const from = before ? (before[field] ?? null) : JOBS_CRM_UNKNOWN[field];
      const to = after?.[field] ?? null;
      if (from !== to) entry(row["id"], field, "changed", from, to);
    }
  }
  if (table === "jobs_crm_keys") {
    if (!before) entry(row["client_id"], "jobs_crm_key", "added", null, "set");
    else if (!after) entry(row["client_id"], "jobs_crm_key", "removed", "set", null);
    else if (before["key"] !== after["key"])
      entry(row["client_id"], "jobs_crm_key", "changed", "set", "set");
  }
  if (table === "client_domains") {
    const name = (r: Row) => String(r["name"]);
    if (!before) entry(row["client_id"], "domain", "added", null, domainText(row));
    else if (!after) entry(row["client_id"], "domain", "removed", domainText(before), null);
    else {
      if (before["name"] !== after["name"])
        entry(row["client_id"], "domain", "changed", before["name"], after["name"]);
      for (const [field, text, columns] of DOMAIN_FIELDS)
        if (columns.some((c) => before[c] !== after[c]))
          entry(
            row["client_id"],
            field,
            "changed",
            `${name(before)} (${text(before)})`,
            `${name(after)} (${text(after)})`,
          );
    }
  }
  if (table === "callsling_companies" && before?.["client_id"] !== row["client_id"]) {
    const company = `${String(row["company_name"])} (Company ${String(row["company_id"])})`;
    const from = before?.["client_id"] ?? "";
    const to = row["client_id"] ?? "";
    if (from !== "") entry(from, "callsling_company", "removed", company, null);
    if (to !== "") entry(to, "callsling_company", "added", null, company);
  }
  if (table === "facade_phone_ring_tos") {
    const at = ringTosByClient(backend.tables).find(
      (r) => r["tracking_number_id"] === row["tracking_number_id"],
    );
    const rings = (ringTo: unknown) =>
      `${String(at?.["phone_number"])} → ${textOrNull(ringTo) ?? "not set"}`;
    const from = before?.["ring_to"] ?? null;
    const to = after?.["ring_to"] ?? null;
    if (at && from !== to) entry(at["client_id"], "ring_to", "changed", rings(from), rings(to));
  }
  if (table === "recipients") {
    if (!before || !after) {
      if (after) entry(row["client_id"], "recipient", "added", null, recipientText(row));
      else entry(row["client_id"], "recipient", "removed", recipientText(row), null);
      return;
    }
    const name = (r: Row) => String(r["name"]);
    const shown: Record<string, (r: Row) => string> = {
      name,
      how: (r) => `${name(r)} (${String(r["how"])})`,
      address: (r) => `${name(r)} (${String(r["address"])})`,
      channels: (r) => `${name(r)} (${Channels.parse(r["channels"]).join(", ")})`,
      switched_on: (r) => `${name(r)} (${r["switched_on"] === true ? "on" : "off"})`,
    };
    for (const [field, show] of Object.entries(shown))
      if (JSON.stringify(before[field]) !== JSON.stringify(after[field]))
        entry(row["client_id"], field, "changed", show(before), show(after));
  }
  if (table === "global_recipients_off") {
    const name = backend.tables.recipients.find((r) => r.id === row["recipient_id"])?.name;
    const [from, to] = before ? ["off", "on"] : ["on", "off"];
    const named = String(name);
    entry(row["client_id"], "from_global", "changed", `${named} (${from})`, `${named} (${to})`);
  }
}

const clientRecipientAdded = new WeakMap<FakeBackend, Set<string>>();
const EMAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function seedClientRecipient(backend: FakeBackend, table: string, row: Row) {
  if (table !== "client_contacts" || row["kind"] !== "own_email") return;
  if (!EMAIL_ADDRESS.test(String(row["value"]))) return;
  const recipients = backend.tables.recipients;
  const added = clientRecipientAdded.get(backend) ?? new Set<string>();
  clientRecipientAdded.set(backend, added);
  if (added.has(String(row["client_id"]))) return;
  added.add(String(row["client_id"]));
  const recipient: FakeRecipient = {
    id: crypto.randomUUID(),
    client_id: String(row["client_id"]),
    name: "the Client",
    how: "email",
    address: String(row["value"]),
    channels: ["form"],
    switched_on: true,
    created_at: E2E_CHANGED_AT.toISOString(),
  };
  recipients.push(recipient);
  logConfigChange(backend, "recipients", undefined, recipient);
}

const CLIENT_LOGGED = ["name", "flag", "active", "trade", "service_area", "owner_name"];
const JOBS_CRM_LOGGED = ["jobs_crm", "jobs_intake", "jobs_access"] as const;

const ROLE_TEXT: Record<string, string> = {
  client_site: "Client site",
  facade_domain: "Facade domain",
  both: "Client site and Facade domain",
};
const party = (column: string, company: string) => (r: Row) =>
  ({ royal_bully: "Royal Bully", client: "the Client", other: String(r[company]) })[
    String(r[column])
  ] ?? "none yet";
const role = (r: Row) => defined(ROLE_TEXT[String(r["role"])]);
const owner = party("owner", "owner_company");
const dns = party("dns_control", "dns_company");
const mail = party("mail_host", "mail_company");
const DOMAIN_FIELDS: [string, (r: Row) => string, string[]][] = [
  ["domain_role", role, ["role"]],
  ["domain_owner", owner, ["owner", "owner_company"]],
  ["domain_dns", dns, ["dns_control", "dns_company"]],
  ["domain_mail", mail, ["mail_host", "mail_company"]],
];
function domainText(r: Row): string {
  return `${String(r["name"])} (${role(r)}; owner: ${owner(r)}; DNS: ${dns(r)}; mail: ${mail(r)})`;
}

// Postgres hides a row the browser may not write.
const browserWrites = (table: string, row: Row, method: string) => {
  if (table === "recipients") return method !== "DELETE" || !isNull(row["client_id"]);
  if (table === "staff") return row["user_id"] !== SIGNED_IN_USER_ID;
  return (
    table !== "client_contacts" ||
    (["own_email", "own_phone"].includes(String(row["kind"])) && row["origin"] === "app")
  );
};

const DOMAIN_FIELD_COLUMNS = [
  "name",
  "role",
  "owner",
  "owner_company",
  "dns_control",
  "dns_company",
  "mail_host",
  "mail_company",
];
const RECIPIENT_COLUMNS = ["name", "how", "address", "channels", "switched_on"];
const GRANTED_COLUMNS: Record<string, Record<string, string[]>> = {
  client_contacts: { POST: ["client_id", "kind", "value"], PATCH: ["value"] },
  client_domains: { POST: ["client_id", ...DOMAIN_FIELD_COLUMNS], PATCH: DOMAIN_FIELD_COLUMNS },
  recipients: { POST: ["client_id", ...RECIPIENT_COLUMNS], PATCH: RECIPIENT_COLUMNS },
  global_recipients_off: { POST: ["client_id", "recipient_id"], PATCH: [] },
  facade_phone_ring_tos: {
    POST: ["tracking_number_id", "ring_to"],
    PATCH: ["tracking_number_id", "ring_to"],
  },
};
const DELETABLE = [
  "client_contacts",
  "client_domains",
  "recipients",
  "global_recipients_off",
  "staff",
];
function refusedByGrant(table: string, method: string, body: unknown): boolean {
  if (table === "config_changes" || table === "jobs_crm_keys") return true;
  if (table === "staff") return method !== "DELETE";
  const granted = GRANTED_COLUMNS[table]?.[method];
  if (!granted) return false;
  return rowsIn(Array.isArray(body) ? body : (body ?? {})).some((row) =>
    Object.keys(row).some((c) => !granted.includes(c)),
  );
}

export async function signedInWith(
  page: Page,
  deliveries: FakeDelivery[],
  tables: Partial<Omit<FakeTables, "callsling_deliveries">> = {},
): Promise<FakeBackend> {
  await page.clock.setFixedTime(E2E_NOW);
  let held: Promise<void> | null = null;
  const contacts = (tables.client_contacts ?? []).map((c) => ({ id: crypto.randomUUID(), ...c }));
  const seeded = tables.recipients ? [] : seededRecipients(tables.global_settings ?? []);
  const backend: FakeBackend = {
    tables: {
      clients: seededClients(),
      callsling_companies: seededCompanies(),
      callsling_numbers: [],
      global_settings: [],
      jobs_crm_keys: [],
      callsling_api_rows: [],
      callsling_sync: [],
      callsling_recordings: [],
      health: [],
      health_changes: [],
      global_recipients_off: [],
      facade_phone_ring_tos: [],
      client_domains: [],
      staff: [
        {
          user_id: SIGNED_IN_USER_ID,
          email: SIGNED_IN_EMAIL,
          added_at: "2026-11-20T00:00:00Z",
          added_by: null,
        },
      ],
      ...tables,
      client_contacts: contacts,
      recipients: tables.recipients ?? seeded,
      config_changes:
        tables.config_changes ??
        [...serverReadHistory(contacts), ...seededRecipientsHistory(seeded)].map((e, i) => ({
          ...e,
          id: i + 1,
        })),
      callsling_deliveries: deliveries,
    },
    writes: [],
    functions: {},
    functionCalls: [],
    holdWrites: () => {
      let release: (() => void) | undefined;
      held = new Promise((resolve) => {
        release = resolve;
      });
      return () => {
        held = null;
        release?.();
      };
    },
  };
  clientRecipientAdded.set(
    backend,
    new Set(
      contacts
        .filter((c) => c.kind === "own_email" && EMAIL_ADDRESS.test(c.value))
        .map((c) => c.client_id),
    ),
  );
  const user = {
    id: SIGNED_IN_USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: SIGNED_IN_EMAIL,
    user_metadata: { full_name: "Stefan" },
    app_metadata: {},
  };
  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const url = new URL(route.request().url());
    const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
    // is_staff() is a read, though PostgREST calls it with a POST.
    const reading = url.pathname === "/rest/v1/rpc/is_staff";
    if (held && !reading && !["GET", "HEAD"].includes(route.request().method())) await held;
    if (table === RING_TOS_BY_CLIENT) return answerView(route, backend, url);
    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (rpc !== undefined) return answerRpc(route, backend, rpc);
    const rows = table === undefined ? undefined : tableRows(backend.tables, table);
    if (table !== undefined && rows) return answerTable(route, backend, table, url, rows);
    if (url.pathname.startsWith("/storage/v1/")) return answerStorage(route, backend, url);
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user });
    const fn = /^\/functions\/v1\/([a-z-]+)$/.exec(url.pathname)?.[1];
    if (fn !== undefined && route.request().method() !== "OPTIONS") {
      backend.functionCalls.push(fn);
      const answer = backend.functions[fn];
      if (answer) return route.fulfill(answer());
    }
    return route.fulfill({ json: {} });
  });
  // Anything else leaving the browser is refused, except the dev server and the app's web font.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => {
    const url = route.request().url();
    if (url.startsWith(`${FAKE_SUPABASE_URL}/`)) return route.fallback();
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)) return route.continue();
    return route.abort();
  });
  const session = {
    access_token: "fake",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "fake",
    user,
  };
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [`sb-${FAKE_PROJECT_REF}-auth-token`, JSON.stringify(session)] as const,
  );
  return backend;
}

const RECORDING_READ = /^\/storage\/v1\/object\/callsling-recordings\/([^/]+)$/;

function answerStorage(route: Route, backend: FakeBackend, url: URL) {
  const callId = RECORDING_READ.exec(url.pathname)?.[1];
  const kept = backend.tables.callsling_recordings.some(
    (r) => r.call_id === callId && (r.stored_at ?? "") !== "",
  );
  const staff = backend.tables.staff.some((s) => s.user_id === SIGNED_IN_USER_ID);
  if ((callId ?? "") === "" || !kept || !staff || route.request().method() !== "GET") {
    return route.fulfill({
      status: 400,
      json: { statusCode: "404", error: "not_found", message: "Object not found" },
    });
  }
  return route.fulfill({ status: 200, contentType: "audio/x-wav", body: silentWav() });
}

function answerView(route: Route, backend: FakeBackend, url: URL) {
  if (!["GET", "HEAD"].includes(route.request().method()))
    return route.fulfill({
      status: 403,
      json: { code: "42501", message: `permission denied for view ${RING_TOS_BY_CLIENT}` },
    });
  return answerTable(route, backend, RING_TOS_BY_CLIENT, url, ringTosByClient(backend.tables));
}

// An unsupported filter is refused, so a test can't pass on rows the real database wouldn't send.
function answerTable(route: Route, backend: FakeBackend, table: string, url: URL, rows: Row[]) {
  const filters: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (!["select", "order", "offset", "limit", "columns", "on_conflict"].includes(key))
      filters[key] = value;
  }
  const unknown = Object.entries(filters).find(
    ([, f]) => !/^(eq\.|gt\.|in\.\(.*\)$|is\.null$)/.test(f),
  );
  if (unknown) {
    return route.fulfill({
      status: 501,
      json: { message: `The fake backend doesn't know the filter ${unknown.join("=")}` },
    });
  }
  const matches = (row: Row) =>
    Object.entries(filters).every(([column, filter]) => {
      if (filter === "is.null") return isNull(row[column]);
      if (filter.startsWith("eq.")) return String(row[column]) === filter.slice(3);
      if (filter.startsWith("gt.")) return String(row[column]) > filter.slice(3);
      return filter.slice(4, -1).split(",").includes(String(row[column]));
    });
  const request = route.request();
  const method = request.method();
  const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
  const answer = (found: Row[]) =>
    route.fulfill({ status: method === "POST" ? 201 : 200, json: one ? found[0] : found });

  if (table === "jobs_crm_keys")
    return route.fulfill({
      status: 403,
      json: { code: "42501", message: `permission denied for table ${table}` },
    });
  if (method === "GET" || method === "HEAD") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? rows.length), MAX_ROWS);
    const found = ordered(rows.filter(matches), url.searchParams.get("order"));
    return answer(found.slice(offset, offset + limit));
  }
  const body: unknown = request.postDataJSON();
  const refused = refusedByGrant(table, method, body);
  if (refused)
    return route.fulfill({
      status: 403,
      json: { code: "42501", message: `permission denied for table ${table}` },
    });
  const clash = uniqueClash(
    table,
    backend.tables,
    body,
    (row) => method === "PATCH" && matches(row),
  );
  if (clash) return route.fulfill({ status: 409, json: clash });
  if (table === "facade_phone_ring_tos" && method === "POST") {
    const known = new Set(backend.tables.callsling_numbers.map((n) => n.tracking_number_id));
    if (rowsIn(body).some((r) => !known.has(String(r["tracking_number_id"]))))
      return route.fulfill({
        status: 409,
        json: { code: "23503", message: "insert or update violates foreign key constraint" },
      });
  }
  if (method === "POST") {
    backend.writes.push({ table, method, filters, body });
    const conflict = url.searchParams.get("on_conflict");
    const merge = (request.headers()["prefer"] ?? "").includes("resolution=merge-duplicates");
    if (conflict !== null && conflict !== "" && merge) {
      const upserted = rowsIn(body).map((row) => {
        const existing = rows.find((r) => r[conflict] === row[conflict]);
        if (existing) {
          const before = { ...existing };
          Object.assign(existing, row);
          logConfigChange(backend, table, before, existing);
          return existing;
        }
        rows.push({ ...row });
        logConfigChange(backend, table, undefined, row);
        return row;
      });
      return answer(upserted);
    }
    const added = rowsIn(body).map((row) => ({
      ...(table === "clients"
        ? {
            id: crypto.randomUUID(),
            flag: null,
            active: true,
            trade: null,
            service_area: null,
            owner_name: null,
            created_at: new Date().toISOString(),
            ...JOBS_CRM_UNKNOWN,
          }
        : {}),
      ...(table === "recipients"
        ? {
            id: crypto.randomUUID(),
            client_id: null,
            channels: [...CHANNELS],
            switched_on: true,
            created_at: E2E_CHANGED_AT.toISOString(),
          }
        : {}),
      ...(table === "client_contacts"
        ? {
            id: crypto.randomUUID(),
            forwards_to: [],
            status: "confirmed",
            origin: "app",
            origin_date: E2E_CHANGED_AT.toISOString().slice(0, 10),
          }
        : {}),
      ...(table === "client_domains"
        ? {
            id: crypto.randomUUID(),
            owner: null,
            owner_company: null,
            dns_control: null,
            dns_company: null,
            mail_host: null,
            mail_company: null,
          }
        : {}),
      ...row,
    }));
    if (!added.every((row) => browserWrites(table, row, method))) {
      backend.writes.pop();
      return route.fulfill({
        status: 403,
        json: {
          code: "42501",
          message: `new row violates row-level security policy for table "${table}"`,
        },
      });
    }
    rows.push(...added);
    for (const row of added) {
      logConfigChange(backend, table, undefined, row);
      seedClientRecipient(backend, table, row);
    }
    return answer(added);
  }
  if (method === "PATCH") {
    backend.writes.push({ table, method, filters, body });
    const changed = rows.filter((row) => matches(row) && browserWrites(table, row, method));
    for (const row of changed) {
      const before = { ...row };
      Object.assign(row, body);
      logConfigChange(backend, table, before, row);
      seedClientRecipient(backend, table, row);
    }
    return answer(changed);
  }
  if (method === "DELETE" && DELETABLE.includes(table)) {
    backend.writes.push({ table, method, filters, body: null });
    const removed = rows.filter((row) => matches(row) && browserWrites(table, row, method));
    for (const row of removed) {
      rows.splice(rows.indexOf(row), 1);
      logConfigChange(backend, table, row, undefined);
    }
    return answer(removed);
  }
  return route.fulfill({ status: 405, json: { message: `${method} isn't faked` } });
}

function answerRpc(route: Route, backend: FakeBackend, name: string) {
  if (name === "is_staff")
    return route.fulfill({
      json: backend.tables.staff.some((s) => s.user_id === SIGNED_IN_USER_ID),
    });
  const args = RowSchema.parse(route.request().postDataJSON() ?? {});
  const keys = backend.tables.jobs_crm_keys;
  const client = String(args["client"]);
  const held = () => keys.find((k) => k.client_id === client);
  const keySet = () => {
    const k = held();
    return k ? [{ set_at: k.set_at, set_by: k.set_by }] : [];
  };
  if (name === "jobs_crm_key_set") return route.fulfill({ json: keySet() });
  if (name === "set_jobs_crm_key") {
    backend.writes.push({ table: `rpc/${name}`, method: "POST", filters: {}, body: args });
    const typed = textOf(args["jobs_crm_key"] ?? "").trim();
    if (typed === "")
      return route.fulfill({
        status: 400,
        json: { code: "22023", message: "Type the Jobs CRM key." },
      });
    const stamp = { set_at: E2E_CHANGED_AT.toISOString(), set_by: SIGNED_IN_EMAIL };
    const existing = held();
    if (!existing) {
      const added = { client_id: client, key: typed, ...stamp };
      keys.push(added);
      logConfigChange(backend, "jobs_crm_keys", undefined, added);
    } else if (existing.key !== typed) {
      const before = { ...existing };
      Object.assign(existing, { key: typed, ...stamp });
      logConfigChange(backend, "jobs_crm_keys", before, existing);
    }
    return route.fulfill({ json: keySet() });
  }
  if (name === "remove_jobs_crm_key") {
    backend.writes.push({ table: `rpc/${name}`, method: "POST", filters: {}, body: args });
    const existing = held();
    if (existing) {
      keys.splice(keys.indexOf(existing), 1);
      logConfigChange(backend, "jobs_crm_keys", existing, undefined);
    }
    return route.fulfill({ status: 204 });
  }
  return route.fulfill({ status: 404, json: { message: `rpc/${name} isn't faked` } });
}

function ordered(rows: Row[], order: string | null): Row[] {
  if (order === null || order === "") return rows;
  const keys = order.split(",").map((part) => {
    const [column = "", direction] = part.split(".");
    return { column, sign: direction === "desc" ? -1 : 1 };
  });
  return [...rows].sort((a, b) => {
    for (const { column, sign } of keys) {
      const x = a[column];
      const y = b[column];
      if (x === y) continue;
      if (isNull(x)) return sign;
      if (isNull(y)) return -sign;
      const diff =
        typeof x === "number" && typeof y === "number" ? x - y : textOf(x).localeCompare(textOf(y));
      if (diff !== 0) return diff * sign;
    }
    return 0;
  });
}

function uniqueClash(
  table: string,
  tables: FakeTables,
  body: unknown,
  updating: (row: Row) => boolean,
) {
  if (table === "client_domains") return takenDomain(tables, body, updating);
  if (table !== "clients") return null;
  const rows: Row[] = tables.clients;
  const names = rowsIn(body)
    .map((row) => row["name"])
    .filter((name) => typeof name === "string")
    .map(nameKey);
  const taken = rows.some((row) => names.includes(nameKey(row["name"])) && !updating(row));
  if (!taken) return null;
  return {
    code: "23505",
    message: 'duplicate key value violates unique constraint "clients_name_unique"',
  };
}

function takenDomain(tables: FakeTables, body: unknown, updating: (row: Row) => boolean) {
  const domains: Row[] = tables.client_domains;
  const sent: unknown[] = Array.isArray(body) ? body : [body];
  for (const row of sent) {
    const name = RowSchema.safeParse(row).data?.["name"];
    if (typeof name !== "string") continue;
    const taken = domains.find((r) => r["name"] === name && !updating(r));
    if (!taken) continue;
    const holder = tables.clients.find((c) => c.id === taken["client_id"])?.name;
    return { code: "23505", message: `${name} is already ${String(holder)}'s domain.` };
  }
  return null;
}

function nameKey(name: unknown): string {
  return String(name).replace(/\s+/g, " ").trim().toLowerCase();
}
