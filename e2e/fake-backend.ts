// A signed-in browser with canned data. Every request to the Supabase project is answered here, so
// a test needs no account and nothing reaches the live backend. Tables are held in memory: reads
// see the rows, and inserts, updates and removals change them and are recorded in `writes` for the
// test. A write lands some time after the click that sent it, so a spec waits for what it asserts
// here, `await expect.poll(() => backend.writes)…`; the lint refuses a synchronous read (#133).
import type { Page, Route } from "@playwright/test";

const PROJECT_REF = "qvlbxkbnzshkpoogcdil";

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
  // Whether Royal Bully still works for it, and its business details (#109).
  active: boolean;
  trade: string | null;
  service_area: string | null;
  owner_name: string | null;
  created_at: string;
  // Its Jobs CRM (#118): null is unknown.
  jobs_crm: string | null;
  jobs_intake: "API" | "manual export" | "unknown";
  jobs_access: "none" | "asked" | "have access";
};

// A Client's Jobs CRM key (supabase/migrations/*_jobs_crm.sql). The browser can't read the table;
// it sets and removes a key through the database's functions, which answer only when and by whom.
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
  // The company an API call on this number belongs to (#67, #68); a test whose calls all come from
  // the webhook may leave it out.
  company_id?: string | null;
};

// Where a Facade phone is shown, its Source (*_where_shown.sql, #112). A Source label typed on the
// CallSling page before #112 is an entry of somewhere else, named as the label was: `labelled`.
export type FakeWhereShown = {
  id: string;
  tracking_number_id: string;
  kind: "client_site" | "google_business_profile" | "ad" | "social_media" | "other";
  domain_id: string | null;
  note: string | null;
};

export function labelled(trackingNumberId: string, label: string): FakeWhereShown {
  return {
    id: `shown-${trackingNumberId}-${label}`,
    tracking_number_id: trackingNumberId,
    kind: "other",
    domain_id: null,
    note: label,
  };
}

// A row read from CallSling's API, kept as received (supabase/migrations/*_callsling_api_rows.sql).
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

// A row of a page the history copy read on 2026-10-20 (#65).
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

// The 15-minute sync's one row, as the browser reads it (supabase/migrations/*_callsling_sync.sql).
export type FakeSync = {
  last_run_started_at: string | null;
  last_run_ended_at: string | null;
  last_run_outcome: "done" | "out-of-time" | "waiting" | "rate-limited" | "failed" | null;
  last_run_message: string | null;
};

// A call's recording as the app keeps it (supabase/migrations/*_callsling_recordings.sql, #71).
export type FakeRecording = {
  call_id: string;
  stored_at: string | null;
  last_error: string | null;
  attempts: number;
  last_tried_at: string | null;
  // Set once CallSling no longer has it (#99); left out, it isn't gone.
  gone_at?: string | null;
};

// A kept recording: its copy plays from the fake bucket.
export function keptRecording(callId: string): FakeRecording {
  return {
    call_id: callId,
    stored_at: "2026-10-22T20:05:00Z",
    last_error: null,
    attempts: 1,
    last_tried_at: "2026-10-22T20:05:00Z",
  };
}

// One second of silence as an 8 kHz 16-bit mono WAV, the format of CallSling's recordings (#65).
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

// A Client's contact, read from our servers or typed in the app (supabase/migrations/
// *_client_contacts.sql, *_contacts_from_server_read.sql and *_config_history.sql). A test may
// leave the id out; the fake gives each row one.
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

// An entry of a Client's History, or Global's (no Client), as the database's triggers write it
// (*_config_history.sql, *_global_recipients.sql).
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

// Where a Facade phone rings, typed on the config page (*_facade_phone_ring_to.sql, #113): one row
// per number in the numbers table, naming no Client; null is cleared.
export type FakeRingTo = {
  tracking_number_id: string;
  ring_to: string | null;
};

// The view the config page reads ring-to numbers from, by the Client each number's company is
// linked to now (*_facade_phone_ring_to.sql). Only read; the browser can't write it.
const RING_TOS_BY_CLIENT = "facade_phone_ring_tos_by_client";

function ringTosByClient(tables: FakeTables): Row[] {
  return tables.callsling_numbers.flatMap((n) => {
    const clientId = tables.callsling_companies.find(
      (c) => c.company_id === n.company_id,
    )?.client_id;
    if (!clientId) return [];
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
// A Client's domain (*_client_domains.sql, #111).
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

// The one row of Global settings, read with the contacts (*_global_settings.sql).
export type FakeGlobalSettings = {
  forward_to: string[];
  origin: "server read";
  origin_date: string;
};

// A recipient: a Client's, or Global's for no Client (supabase/migrations/*_global_recipients.sql,
// #115).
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

// A Global recipient switched off for one Client (*_client_recipients.sql, #116).
export type FakeGlobalRecipientOff = { client_id: string; recipient_id: string };

// A Health row (supabase/migrations/*_health.sql, #96).
export type FakeHealth = {
  system: string;
  key: string;
  status: "ok" | "failed" | "warn" | "info" | "not-reached";
  checked_at: string;
  failing_since: string | null;
  message: string | null;
  retry_at: string | null;
};

// A change of a Health row's status, as the database's trigger logs it.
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

// Every table the app reads, by its name in the database. A new table is a new entry here.
export type FakeTables = {
  callsling_deliveries: FakeDelivery[];
  clients: FakeClient[];
  callsling_companies: FakeCompany[];
  // Empty unless a test gives it rows. In the database a trigger adds a row for each number a
  // delivery names (supabase/migrations/*_callsling_numbers.sql); the app doesn't rely on it, so
  // an empty table here also stands for a number seen only in the browser.
  callsling_numbers: FakeNumber[];
  // Empty unless a test gives it rows: no number is shown anywhere, so each is its own Source. The
  // browser adds, changes and removes them (#112).
  where_shown: FakeWhereShown[];
  // Empty unless a test gives it rows. The browser adds, changes and removes Own emails and Own
  // phones typed in the app, and nothing else (#108).
  client_contacts: FakeContact[];
  // Empty unless a test gives it rows, each for a number in callsling_numbers. The browser sets,
  // changes and clears them, and removes none (#113).
  facade_phone_ring_tos: FakeRingTo[];
  // Written only as the database's triggers would: a write to a contact, a Client or a ring-to
  // number logs here, and the server read a test gives starts each of its Clients' History (#108).
  config_changes: FakeConfigChange[];
  // Empty unless a test gives it rows. The browser adds, changes and removes them (#111).
  client_domains: FakeDomain[];
  // Empty unless a test gives it its row: the browser can't write to it either (#56).
  global_settings: FakeGlobalSettings[];
  // Empty unless a test gives it rows. No browser reads or writes it: the key functions do (#118).
  jobs_crm_keys: FakeJobsCrmKey[];
  // Michael, seeded from the Global forward as the database seeds him, unless a test gives rows.
  // The browser adds and changes recipients, and removes a Client's own (#115, #116). An Own email
  // added while its Client has no recipient of its own adds the Client, as the database does.
  recipients: FakeRecipient[];
  // Empty unless a test gives it rows. The browser adds and removes them (#116).
  global_recipients_off: FakeGlobalRecipientOff[];
  // Empty unless a test gives it rows, as before the history is loaded (#68). Read-only too.
  callsling_api_rows: FakeApiRow[];
  // Empty unless a test gives it its row, as when the browser can't read it yet. Read-only (#69).
  callsling_sync: FakeSync[];
  // Empty unless a test gives it rows, as before any recording is queued. Read-only (#71).
  callsling_recordings: FakeRecording[];
  // Empty unless a test gives them rows, as before anything is checked. Read-only (#96).
  health: FakeHealth[];
  health_changes: FakeHealthChange[];
};

export type FakeWrite = {
  table: string;
  method: "POST" | "PATCH" | "DELETE";
  // The PostgREST filters the write was limited to, e.g. { id: "eq.…" }.
  filters: Record<string, string>;
  body: unknown;
};

export type FakeBackend = {
  tables: FakeTables;
  writes: FakeWrite[];
  // Holds every write's answer until the returned function is called, so a test can look at the
  // page while a save is pending. Reads are still answered.
  holdWrites: () => () => void;
  // Edge functions a test stands in for, by name; any other answers `{}`. Each call's name is kept.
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

// A call in the shape of the real `user.call` delivery of 2026-10-17, with made-up numbers. `call`
// replaces any of the call's own fields.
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
      caller_phone_number: `+1555010030${id}`,
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Inbound",
      tracking_phone_number: `+1555010080${id}`,
      recording_url: null,
      tracking_number_id: 70000 + id,
      company: { company_name: company[0], company_id: company[1] },
      campaign: { campaign_name: campaign[0], campaign_id: campaign[1] },
      ...call,
    },
  };
}

// Fixed ids, so a test can open a Client's address directly.
// Flying Cow Roofing's CallSling company and its campaign, WB Roofing: [company, campaign], each
// [name, ID], to spread into fakeCall. The company seededCompanies links to Flying Cow, and the one
// most tests' calls come from, named once here (#159).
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

// A Client's Jobs CRM before anyone records it, as the columns' defaults are (#118).
const JOBS_CRM_UNKNOWN = { jobs_crm: null, jobs_intake: "unknown", jobs_access: "none" } as const;

const ART_FLAG = "Two CallSling companies with this name ring different phones. One Client or two?";

// The same Clients and links as the seed in supabase/migrations/*_clients.sql, plus the Clients with
// Facade email work (*_clients_with_facade_email_work.sql).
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
  // The 11 linked companies, keyed by company ID once *_by_company_id.sql has run. That migration
  // also adds CallSling's unlinked former companies; a test that needs one adds its own.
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

// "Now" in the browser for every test: Tuesday 20 Oct 2026, noon Central, a few days after the
// made-up calls. A Client's view counts the last 30 days from now (#51), so the real clock would
// let the calls age out of it.
export const E2E_NOW = new Date("2026-10-20T17:00:00Z");

// The signed-in user every test is, whose email the History names (#108).
const SIGNED_IN_EMAIL = "stefan@example.com";

// When the database stamps a change made in a test: its own clock, not the browser's fixed "now",
// and after the server read the tests give (29 Oct). Noon Central on Wednesday 4 Nov 2026.
export const E2E_CHANGED_AT = new Date("2026-11-04T18:00:00Z");

// The most rows the database returns for one request (Supabase's max rows).
const MAX_ROWS = 1000;

// The server read's entry for each Client and day its rows hold, as the migration enters the reads
// already held.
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

// Michael: email to each address of the Global forward the server read found, every Channel, on,
// added outside the app on the day of the read, as the database seeds him (#115).
function seededRecipients(global: FakeGlobalSettings[]): FakeRecipient[] {
  const read = global[0];
  return (read?.forward_to ?? []).map((address) => ({
    id: crypto.randomUUID(),
    client_id: null,
    name: "Michael",
    how: "email",
    address,
    channels: [...CHANNELS],
    switched_on: true,
    created_at: `${read!.origin_date}T18:00:00Z`,
  }));
}

// A recipient as History shows it, as public.recipient_text() writes it.
function recipientText(r: Row): string {
  const on = r["switched_on"] ? "on" : "off";
  const channels = (r["channels"] as string[]).join(", ");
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

// What the database's triggers log for a write to a contact, a Client, a CallSling company's
// link (*_config_history.sql), a recipient (*_global_recipients.sql) or a ring-to number
// (*_facade_phone_ring_to.sql), stamped at
// E2E_CHANGED_AT. `before` and `after` are a row as it was and is; one of them is missing for a
// row added or removed.
function logConfigChange(backend: FakeBackend, table: string, before?: Row, after?: Row) {
  const log = backend.tables.config_changes;
  const row = (after ?? before)!;
  const entry = (
    clientId: unknown,
    field: string,
    change: FakeConfigChange["change"],
    from: unknown,
    to: unknown,
  ) =>
    log.push({
      id: Math.max(0, ...log.map((e) => e.id)) + 1,
      client_id: clientId == null ? null : String(clientId),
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
      before: from == null ? null : String(from),
      after: to == null ? null : String(to),
      changed_by: SIGNED_IN_EMAIL,
      changed_at: E2E_CHANGED_AT.toISOString(),
    });
  if (table === "client_contacts") {
    const kind = String(row["kind"]);
    if (!before) entry(row["client_id"], kind, "added", null, after!["value"]);
    else if (!after) entry(row["client_id"], kind, "removed", before["value"], null);
    else if (before["value"] !== after["value"])
      entry(row["client_id"], kind, "changed", before["value"], after["value"]);
  }
  if (table === "clients") {
    // Whether a Client is active is logged as "active" or "inactive" (#109).
    const logged = (r: Row | undefined, field: string) =>
      field === "active" && r ? (r["active"] ? "active" : "inactive") : (r?.[field] ?? null);
    // A Client added is logged by its name, then with what it was added with: a flag, inactive,
    // or a detail.
    if (!before) entry(row["id"], "name", "added", null, after!["name"]);
    for (const field of CLIENT_LOGGED) {
      if (!before && field === "name") continue;
      const from = before ? logged(before, field) : field === "active" ? "active" : null;
      const to = logged(after, field);
      if (from !== to) entry(row["id"], field, "changed", before ? from : null, to);
    }
    // The Jobs CRM columns, by a trigger of their own that fires after the one above
    // (*_jobs_crm.sql, #118): a Client added is logged with any not at its default.
    for (const field of JOBS_CRM_LOGGED) {
      const from = before ? (before[field] ?? null) : JOBS_CRM_UNKNOWN[field];
      const to = after![field] ?? null;
      if (from !== to) entry(row["id"], field, "changed", from, to);
    }
  }
  // A key is logged as "set" or "removed", never the key (#118).
  if (table === "jobs_crm_keys") {
    if (!before) entry(row["client_id"], "jobs_crm_key", "added", null, "set");
    else if (!after) entry(row["client_id"], "jobs_crm_key", "removed", "set", null);
    else if (before["key"] !== after["key"])
      entry(row["client_id"], "jobs_crm_key", "changed", "set", "set");
  }
  if (table === "where_shown") {
    // Under the Client the number is at now, as the database's view of Facade phones gives it
    // (facade_phone_ring_tos_by_client, #152); a number no Client has is nobody's config.
    const clientOf = (r: Row) =>
      ringTosByClient(backend.tables).find(
        (n) => n["tracking_number_id"] === r["tracking_number_id"],
      )?.["client_id"] as string | undefined;
    const was = before && clientOf(before);
    const now = after && clientOf(after);
    const moved = before && after && before["tracking_number_id"] !== after["tracking_number_id"];
    if (was && (!after || moved))
      entry(was, "where_shown", "removed", shownText(backend, before), null);
    if (now && (!before || moved))
      entry(now, "where_shown", "added", null, shownText(backend, after));
    else if (
      now &&
      before &&
      !moved &&
      ["kind", "domain_id", "note"].some((field) => before[field] !== after![field])
    )
      entry(now, "where_shown", "changed", shownText(backend, before), shownText(backend, after!));
  }
  if (table === "client_domains") {
    const name = (r: Row) => String(r["name"]);
    if (!before) entry(row["client_id"], "domain", "added", null, domainText(after!));
    else if (!after) entry(row["client_id"], "domain", "removed", domainText(before), null);
    else {
      if (before["name"] !== after["name"])
        entry(row["client_id"], "domain", "changed", before["name"], after["name"]);
      // Compared by the stored values, as the trigger does (review 1, F1).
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
    if (before?.["client_id"])
      entry(before["client_id"], "callsling_company", "removed", company, null);
    if (row["client_id"]) entry(row["client_id"], "callsling_company", "added", null, company);
  }
  if (table === "facade_phone_ring_tos") {
    // Logged at the Client the number is at now, named by the numbers table's phone number; a
    // number linked to no Client has no History. The browser never moves a row.
    const at = ringTosByClient(backend.tables).find(
      (r) => r["tracking_number_id"] === row["tracking_number_id"],
    );
    const rings = (ringTo: unknown) =>
      `${String(at?.["phone_number"])} → ${ringTo == null ? "not set" : String(ringTo)}`;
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
      channels: (r) => `${name(r)} (${(r["channels"] as string[]).join(", ")})`,
      switched_on: (r) => `${name(r)} (${r["switched_on"] ? "on" : "off"})`,
    };
    for (const [field, show] of Object.entries(shown))
      if (JSON.stringify(before[field]) !== JSON.stringify(after![field]))
        entry(row["client_id"], field, "changed", show(before), show(after!));
  }
  if (table === "global_recipients_off") {
    const name = backend.tables.recipients.find((r) => r.id === row["recipient_id"])?.name;
    const [from, to] = before ? ["off", "on"] : ["on", "off"];
    entry(row["client_id"], "from_global", "changed", `${name} (${from})`, `${name} (${to})`);
  }
}

// How the where-shown trigger writes an entry: the number and its place (*_where_shown.sql).
const KIND_TEXT: Record<string, string> = {
  client_site: "Client site",
  google_business_profile: "Google Business Profile",
  ad: "Ad",
  social_media: "Social media",
};
function shownText(backend: FakeBackend, r: Row): string {
  const phone = backend.tables.callsling_numbers.find(
    (n) => n.tracking_number_id === r["tracking_number_id"],
  )?.phone_number;
  const domain = backend.tables.client_domains.find((d) => d.id === r["domain_id"])?.name;
  const place =
    r["kind"] === "other"
      ? `Somewhere else: ${String(r["note"])}`
      : `${KIND_TEXT[String(r["kind"])]}${domain ? ` ${domain}` : ""}${r["note"] ? `: ${String(r["note"])}` : ""}`;
  return `${phone} (${place})`;
}

// As record_where_shown_number (*_where_shown.sql): a number the table lacks, or holds without a
// company, gets its phone number and company from the newest API read listing it, else the newest
// call delivery naming both; nothing set is overwritten.
function recordShownNumber(backend: FakeBackend, trackingNumberId: string) {
  const held = backend.tables.callsling_numbers.find(
    (n) => n.tracking_number_id === trackingNumberId,
  );
  if (held?.company_id) return;
  const field = (value: unknown) =>
    typeof value === "number" || (typeof value === "string" && value.trim() && value.trim() !== "0")
      ? String(value).trim()
      : null;
  const listed = backend.tables.callsling_api_rows
    .filter((r) => r.kind === "tracking_number" && r.callsling_id === trackingNumberId)
    .sort((a, b) => b.read_at.localeCompare(a.read_at) || b.stored_at.localeCompare(a.stored_at))
    .map((r) => r.payload as Row)[0];
  let found: { phone: string | null; company: string | null } | undefined = listed && {
    phone: field(listed["tracking_phone_number"]),
    company: field(listed["company_id"]),
  };
  if (!found?.phone)
    found = [...backend.tables.callsling_deliveries]
      .sort((a, b) => a.received_at.localeCompare(b.received_at))
      .map((d) => (d.payload as { call?: Row } | null)?.call)
      .filter(
        (call): call is Row => !!call && field(call["tracking_number_id"]) === trackingNumberId,
      )
      .map((call) => ({
        phone: field(call["tracking_phone_number"]),
        company: field((call["company"] as Row | undefined)?.["company_id"]),
      }))
      .filter((seen) => seen.phone && seen.company)
      .at(-1);
  if (!found?.phone) return;
  if (!held)
    backend.tables.callsling_numbers.push({
      tracking_number_id: trackingNumberId,
      phone_number: found.phone,
      company_id: found.company,
    });
  else held.company_id = found.company;
}

// The Client as its own recipient, from its first Own email that is an address, added or changed
// into one, whatever else its list holds, as the database's trigger adds it
// (*_client_recipients.sql), and logged after the Own email. Added once: after that it is staff's,
// so removing it doesn't bring it back with the next Own email.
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

// The Client columns its History logs, in the trigger's order (*_client_business_details.sql).
const CLIENT_LOGGED = ["name", "flag", "active", "trade", "service_area", "owner_name"];
const JOBS_CRM_LOGGED = ["jobs_crm", "jobs_intake", "jobs_access"] as const;

// How the domains' trigger writes a domain and each of its fields (*_client_domains.sql).
const ROLE_TEXT: Record<string, string> = {
  client_site: "Client site",
  facade_domain: "Facade domain",
  both: "Client site and Facade domain",
};
const party = (column: string, company: string) => (r: Row) =>
  ({ royal_bully: "Royal Bully", client: "the Client", other: String(r[company]) })[
    String(r[column])
  ] ?? "none yet";
const DOMAIN_FIELDS: [string, (r: Row) => string, string[]][] = [
  ["domain_role", (r) => ROLE_TEXT[String(r["role"])]!, ["role"]],
  ["domain_owner", party("owner", "owner_company"), ["owner", "owner_company"]],
  ["domain_dns", party("dns_control", "dns_company"), ["dns_control", "dns_company"]],
  ["domain_mail", party("mail_host", "mail_company"), ["mail_host", "mail_company"]],
];
function domainText(r: Row): string {
  const [role, owner, dns, mail] = DOMAIN_FIELDS.map(([, text]) => text(r));
  return `${String(r["name"])} (${role}; owner: ${owner}; DNS: ${dns}; mail: ${mail})`;
}

// The contacts' row-level security: the browser writes only the Own emails and Own phones typed in
// the app; the recipients': any, but it removes only a Client's own (#116). A row it may not write
// is hidden from a change or removal, as Postgres hides it.
const browserWrites = (table: string, row: Row, method: string) => {
  if (table === "recipients") return method !== "DELETE" || row["client_id"] != null;
  return (
    table !== "client_contacts" ||
    (["own_email", "own_phone"].includes(String(row["kind"])) && row["origin"] === "app")
  );
};

// The database's grants, where they are narrower than the table: the browser names a contact's
// Client, kind and value and later changes its value alone; it names a new recipient's Client but
// never changes one's (#116); it adds a switch-off by its Client and recipient; it names a domain's
// Client when adding it, and never changes it (*_client_domains.sql); it only reads the History,
// which its triggers write (*_config_history.sql); it writes no Jobs CRM key (#118); and it names a
// ring-to number by its tracking number and ring-to alone, adding or upserting it
// (*_facade_phone_ring_to.sql); and it adds and removes where a Facade phone is shown, and changes
// no entry (*_where_shown.sql). Postgres refuses the whole write.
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
  where_shown: { POST: ["tracking_number_id", "kind", "domain_id", "note"], PATCH: [] },
};
// Their policies let the browser remove rows (#108, #111, #112, #116).
const DELETABLE = [
  "client_contacts",
  "client_domains",
  "recipients",
  "global_recipients_off",
  "where_shown",
];
// The browser only reads these: the History, which the triggers write (#108), a Jobs CRM's key
// (#118), and the numbers, which the sync and the deliveries' trigger add since a number's Source
// moved to where it is shown (#112).
const READ_ONLY = ["config_changes", "jobs_crm_keys", "callsling_numbers"];
// A read never gets here.
function refusedByGrant(table: string, method: string, body: unknown): boolean {
  if (READ_ONLY.includes(table)) return true;
  const granted = GRANTED_COLUMNS[table]?.[method];
  if (!granted) return false;
  const rows = (Array.isArray(body) ? body : [body ?? {}]) as Row[];
  return rows.some((row) => Object.keys(row).some((c) => !granted.includes(c)));
}

// Deliveries, plus any table a test wants to differ from the seed.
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
      where_shown: [],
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
      let release = () => {};
      held = new Promise((resolve) => (release = resolve));
      return () => {
        held = null;
        release();
      };
    },
  };
  // A Client a test gives an Own email that is an address was given its own recipient when it was
  // set, as the database does, so changing it adds none; a test that wants it lists it.
  clientRecipientAdded.set(
    backend,
    new Set(
      contacts
        .filter((c) => c.kind === "own_email" && EMAIL_ADDRESS.test(c.value))
        .map((c) => c.client_id),
    ),
  );
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: SIGNED_IN_EMAIL,
    user_metadata: { full_name: "Stefan" },
    app_metadata: {},
  };
  await page.route(`https://${PROJECT_REF}.supabase.co/**`, async (route) => {
    const url = new URL(route.request().url());
    const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (held && !["GET", "HEAD"].includes(route.request().method())) await held;
    if (table === RING_TOS_BY_CLIENT) return answerView(route, backend, url);
    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (rpc) return answerRpc(route, backend, rpc);
    if (table && table in backend.tables) return answerTable(route, backend, table, url);
    if (url.pathname.startsWith("/storage/v1/")) return answerStorage(route, backend, url);
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user });
    const fn = /^\/functions\/v1\/([a-z-]+)$/.exec(url.pathname)?.[1];
    if (fn && route.request().method() !== "OPTIONS") {
      backend.functionCalls.push(fn);
      const answer = backend.functions[fn];
      if (answer) return route.fulfill(answer());
    }
    return route.fulfill({ json: {} });
  });
  // Anything else leaving the browser is refused, except the dev server and the app's web font.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => {
    const url = route.request().url();
    if (url.startsWith(`https://${PROJECT_REF}.supabase.co/`)) return route.fallback();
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
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    `sb-${PROJECT_REF}-auth-token`,
    JSON.stringify(session),
  ] as const);
  return backend;
}

// Enough of Supabase Storage for playing a kept recording (#71): a signed address for a copy the
// recordings table says is kept, and the copy itself at that address. A copy that isn't kept is
// "not found", as the private bucket would answer.
const RECORDING_SIGN = /^\/storage\/v1\/object\/sign\/callsling-recordings\/([^/]+)$/;

function answerStorage(route: Route, backend: FakeBackend, url: URL) {
  const callId = RECORDING_SIGN.exec(url.pathname)?.[1];
  const kept = backend.tables.callsling_recordings.some((r) => r.call_id === callId && r.stored_at);
  if (!callId || !kept) {
    return route.fulfill({
      status: 400,
      json: { statusCode: "404", error: "not_found", message: "Object not found" },
    });
  }
  if (route.request().method() === "POST") {
    return route.fulfill({
      json: { signedURL: `/object/sign/callsling-recordings/${callId}?token=fake-${callId}` },
    });
  }
  return route.fulfill({ status: 200, contentType: "audio/x-wav", body: silentWav() });
}

// The ring-to numbers by Client, as the database's view gives them, read as a table is; a write
// to it is refused.
function answerView(route: Route, backend: FakeBackend, url: URL) {
  if (!["GET", "HEAD"].includes(route.request().method()))
    return route.fulfill({
      status: 403,
      json: { code: "42501", message: `permission denied for view ${RING_TOS_BY_CLIENT}` },
    });
  return answerTable(route, backend, RING_TOS_BY_CLIENT, url, ringTosByClient(backend.tables));
}

// Enough of PostgREST for what the app sends: `col=eq.value`, `col=in.(a,b)`, `col=is.null` and
// `col=gt.value` filters (a greater value compared as text, as uuids order), offset and limit
// paging, inserts, upserts (`on_conflict` with merge-duplicates), updates, and removals
// of contacts. Any other
// filter is refused, so a test can't pass on rows the real database wouldn't send (review
// of #88: texts were filtered out live, but not here). Rows come back in `order`'s order
// (`col.desc,other`), so a limited read gets the rows the database would send (#96: Health's latest
// changes).
function answerTable(
  route: Route,
  backend: FakeBackend,
  table: string,
  url: URL,
  rows = backend.tables[table as keyof FakeTables] as Row[],
) {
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
      if (filter === "is.null") return row[column] == null;
      if (filter.startsWith("eq.")) return String(row[column]) === filter.slice(3);
      if (filter.startsWith("gt.")) return String(row[column]) > filter.slice(3);
      return filter.slice(4, -1).split(",").includes(String(row[column]));
    });
  const request = route.request();
  const method = request.method();
  const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
  const answer = (found: Row[]) =>
    route.fulfill({ status: method === "POST" ? 201 : 200, json: one ? found[0] : found });

  // No browser role reads the keys (#118): Postgres refuses the whole read.
  if (table === "jobs_crm_keys")
    return route.fulfill({
      status: 403,
      json: { code: "42501", message: `permission denied for table ${table}` },
    });
  if (method === "GET" || method === "HEAD") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    // Lovable Cloud answers a read with 1000 rows at most, however many it asks for.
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
  // A ring-to number is kept only for a number the numbers table has (its foreign key).
  if (table === "facade_phone_ring_tos" && method === "POST") {
    const known = new Set(backend.tables.callsling_numbers.map((n) => n.tracking_number_id));
    const rows = (Array.isArray(body) ? body : [body]) as Row[];
    if (rows.some((r) => !known.has(String(r["tracking_number_id"]))))
      return route.fulfill({
        status: 409,
        json: { code: "23503", message: "insert or update violates foreign key constraint" },
      });
  }
  if (method === "POST") {
    backend.writes.push({ table, method, filters, body });
    // An upsert changes the row its conflict column matches, and adds the rest; either is logged
    // as the database's triggers would.
    const conflict = url.searchParams.get("on_conflict");
    const merge = (request.headers()["prefer"] ?? "").includes("resolution=merge-duplicates");
    if (conflict && merge) {
      const upserted = (Array.isArray(body) ? body : [body]).map((row: Row) => {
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
    const added = (Array.isArray(body) ? body : [body]).map((row: Row) => ({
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
      // The defaults of a recipient added in the app: Global, every Channel, on.
      ...(table === "recipients"
        ? {
            id: crypto.randomUUID(),
            client_id: null,
            channels: [...CHANNELS],
            switched_on: true,
            created_at: E2E_CHANGED_AT.toISOString(),
          }
        : {}),
      // The defaults of a contact typed in the app.
      ...(table === "client_contacts"
        ? {
            id: crypto.randomUUID(),
            forwards_to: [],
            status: "confirmed",
            origin: "app",
            origin_date: E2E_CHANGED_AT.toISOString().slice(0, 10),
          }
        : {}),
      ...(table === "where_shown" ? { id: crypto.randomUUID(), domain_id: null, note: null } : {}),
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
    // A number the table lacks, or holds without a company, is first recorded from CallSling's
    // stored data, as the database's trigger does (record_where_shown_number); then an entry must
    // name a number the table has (its foreign key).
    if (table === "where_shown")
      for (const row of added)
        recordShownNumber(backend, String((row as Row)["tracking_number_id"]));
    const unknownNumber =
      table === "where_shown" &&
      added.some(
        (row) =>
          !backend.tables.callsling_numbers.some(
            (n) => n.tracking_number_id === (row as Row)["tracking_number_id"],
          ),
      );
    if (unknownNumber) {
      backend.writes.pop();
      return route.fulfill({
        status: 409,
        json: {
          code: "23503",
          message: 'insert or update on table "where_shown" violates foreign key constraint',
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
      // A Client-site domain is first cleared from each entry that names it (#112).
      if (table === "client_domains")
        for (const shown of backend.tables.where_shown.filter((w) => w.domain_id === row["id"])) {
          const was = { ...shown };
          shown.domain_id = null;
          logConfigChange(backend, "where_shown", was, shown);
        }
      rows.splice(rows.indexOf(row), 1);
      logConfigChange(backend, table, row, undefined);
    }
    return answer(removed);
  }
  return route.fulfill({ status: 405, json: { message: `${method} isn't faked` } });
}

// The Jobs CRM key's functions (supabase/migrations/*_jobs_crm.sql, #118), called as PostgREST's
// `rpc/<name>`. Setting or removing a key is recorded in `writes` as `rpc/<name>`; reading when it
// was set isn't a write. The same key again changes nothing, as in the database.
function answerRpc(route: Route, backend: FakeBackend, name: string) {
  const args = (route.request().postDataJSON() ?? {}) as Row;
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
    const typed = String(args["jobs_crm_key"] ?? "").trim();
    if (!typed)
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

// PostgREST's `order=a.desc,b.asc`. Numbers compare as numbers, anything else as text; nulls go
// last ascending and first descending, as Postgres puts them.
function ordered(rows: Row[], order: string | null): Row[] {
  if (!order) return rows;
  const keys = order.split(",").map((part) => {
    const [column = "", direction] = part.split(".");
    return { column, sign: direction === "desc" ? -1 : 1 };
  });
  return [...rows].sort((a, b) => {
    for (const { column, sign } of keys) {
      const x = a[column];
      const y = b[column];
      if (x === y) continue;
      if (x == null) return sign;
      if (y == null) return -sign;
      const diff =
        typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      if (diff !== 0) return diff * sign;
    }
    return 0;
  });
}

// The database's unique Client name (supabase/migrations/*_clients.sql), refused as PostgREST
// does: a write giving a Client a name another Client already has, ignoring case and spacing as
// the database's index does, and a domain name another domain has (#111). Nothing is recorded.
// `updating` is the rows a PATCH changes, which may keep their own name.
function uniqueClash(
  table: string,
  tables: FakeTables,
  body: unknown,
  updating: (row: Row) => boolean,
) {
  if (table === "client_domains") return takenDomain(tables, body, updating);
  if (table !== "clients") return null;
  const rows = tables.clients as Row[];
  const names = (Array.isArray(body) ? body : [body])
    .map((row: Row) => row["name"])
    .filter((name) => typeof name === "string")
    .map(nameKey);
  const taken = rows.some((row) => names.includes(nameKey(row["name"])) && !updating(row));
  if (!taken) return null;
  return {
    code: "23505",
    message: 'duplicate key value violates unique constraint "clients_name_unique"',
  };
}

// A domain name another domain has, refused naming its Client as the domains' trigger does
// (*_client_domains.sql).
function takenDomain(tables: FakeTables, body: unknown, updating: (row: Row) => boolean) {
  for (const row of (Array.isArray(body) ? body : [body]) as (Row | null)[]) {
    // A removal has no body, and a change may keep the name.
    if (typeof row?.["name"] !== "string") continue;
    const taken = (tables.client_domains as Row[]).find(
      (r) => r["name"] === row["name"] && !updating(r),
    );
    if (!taken) continue;
    const holder = tables.clients.find((c) => c.id === taken["client_id"])?.name;
    return { code: "23505", message: `${String(row["name"])} is already ${holder}'s domain.` };
  }
  return null;
}

// The index's expression, lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))).
function nameKey(name: unknown): string {
  return String(name).replace(/\s+/g, " ").trim().toLowerCase();
}
