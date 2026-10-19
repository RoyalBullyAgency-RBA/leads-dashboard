// A signed-in browser with canned data. Every request to the Supabase project is answered here, so
// a test needs no account and nothing reaches the live backend. Tables are held in memory: reads
// see the rows, and inserts and updates change them and are recorded in `writes` for the test.
import type { Page, Route } from "@playwright/test";
import type { ImportSummary } from "../src/lib/callsling";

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
  facade_email: string | null;
  flag: string | null;
  created_at: string;
};

export type FakeCompany = {
  campaign_id: string;
  campaign_name: string;
  company_name: string;
  company_id: string | null;
  client_id: string | null;
};

export type FakeNumber = {
  tracking_number_id: string;
  phone_number: string;
  source: string | null;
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
  // Call Reports imports (#42) and their rows, empty unless a test gives or uploads some.
  callsling_imports: FakeImport[];
  callsling_import_rows: FakeImportRow[];
};

export type FakeImport = {
  id: string;
  uploaded_at: string;
  uploaded_by_email: string | null;
  file_name: string;
  summary: ImportSummary;
  removed_at: string | null;
  removed_by_email: string | null;
};

export type FakeImportRow = {
  import_id: string;
  line: number;
  call_id: string;
  called_at: string;
  row: Record<string, string>;
};

export type FakeWrite = {
  table: string;
  method: "POST" | "PATCH";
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
  // Edge functions a test answers itself, by name, e.g. with the real handler over an in-memory
  // store. Any other function answers `{}`.
  functions: Record<string, (request: Request) => Promise<Response>>;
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
} as const;

const ART_FLAG = "Two CallSling companies with this name ring different phones. One Client or two?";

// The same Clients and links as the seed in supabase/migrations/*_clients.sql.
export function seededClients(): FakeClient[] {
  const client = (id: string, name: string, flag: string | null = null): FakeClient => ({
    id,
    name,
    facade_email: null,
    flag,
    created_at: "2026-10-18T12:00:00Z",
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
  ];
}

export function seededCompanies(): FakeCompany[] {
  const company = (
    campaignId: string,
    campaignName: string,
    companyName: string,
    clientId: string,
    companyId: string | null = null,
  ): FakeCompany => ({
    campaign_id: campaignId,
    campaign_name: campaignName,
    company_name: companyName,
    company_id: companyId,
    client_id: clientId,
  });
  const ids = CLIENT_IDS;
  return [
    company("13080964", "Anderson Plumbing", "Anderson Plumbing", ids.anderson),
    company("13082737", "Art Electric & HVAC", "Art Electric & HVAC", ids.art),
    company("13082801", "Art HVAC", "Art Electric & HVAC", ids.art),
    company("13082853", "Drainiacz", "Drainiacz", ids.drainiacz),
    company("13082851", "Johns Roofing", "Johns Roofing", ids.johns),
    company("13082399", "Mobile Monkeys Garage", "Mobile Monkeys Garage", ids.mobileMonkeys),
    company("13081252", "North Dallas Roofing Camp", "North Dallas Roofing", ids.northDallas),
    company("13082339", "Nu Sunn", "Nu Sunn", ids.nuSunn),
    company("13074392", "RoyalBully Agency", "RoyalBully Agency", ids.royalBully, "36147"),
    company("13082681", "Trake Construction", "Trake Construction", ids.trake),
    company("13082531", "WB Roofing", "Flying Cow Roofing", ids.flyingCow),
  ];
}

// Deliveries, plus any table a test wants to differ from the seed.
export async function signedInWith(
  page: Page,
  deliveries: FakeDelivery[],
  tables: Partial<Omit<FakeTables, "callsling_deliveries">> = {},
): Promise<FakeBackend> {
  let held: Promise<void> | null = null;
  const backend: FakeBackend = {
    tables: {
      clients: seededClients(),
      callsling_companies: seededCompanies(),
      callsling_numbers: [],
      callsling_imports: [],
      callsling_import_rows: [],
      ...tables,
      callsling_deliveries: deliveries,
    },
    writes: [],
    functions: {},
    holdWrites: () => {
      let release = () => {};
      held = new Promise((resolve) => (release = resolve));
      return () => {
        held = null;
        release();
      };
    },
  };
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "stefan@example.com",
    user_metadata: { full_name: "Stefan" },
    app_metadata: {},
  };
  await page.route(`https://${PROJECT_REF}.supabase.co/**`, async (route) => {
    const url = new URL(route.request().url());
    const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (held && !["GET", "HEAD"].includes(route.request().method())) await held;
    if (table && table in backend.tables) return answerTable(route, backend, table, url);
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user });
    const fn = /^\/functions\/v1\/([a-z-]+)$/.exec(url.pathname)?.[1];
    const handler = fn ? backend.functions[fn] : undefined;
    if (handler) return answerFunction(route, handler);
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

// Hands the browser's request to the test's handler, and its answer back to the browser.
async function answerFunction(route: Route, handler: (request: Request) => Promise<Response>) {
  const request = route.request();
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  };
  if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const response = await handler(
    new Request(request.url(), {
      method: request.method(),
      headers: await request.allHeaders(),
      body: request.postData() ?? null,
    }),
  );
  return route.fulfill({
    status: response.status,
    headers: { ...Object.fromEntries(response.headers), ...cors },
    body: await response.text(),
  });
}

// The API's own cap: at most this many rows per request, whatever the request asks for.
const MAX_ROWS = 1000;

// Enough of PostgREST for what the app sends: `col=eq.value` filters, offset and limit paging
// under the API's 1,000-row cap, inserts, upserts (`on_conflict` with merge-duplicates) and
// updates. Ordering is left to the app, which sorts what it shows.
function answerTable(route: Route, backend: FakeBackend, table: string, url: URL) {
  const rows = backend.tables[table as keyof FakeTables] as Row[];
  const filters: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (!["select", "order", "offset", "limit", "columns", "on_conflict"].includes(key))
      filters[key] = value;
  }
  const matches = (row: Row) =>
    Object.entries(filters).every(([column, filter]) =>
      filter.startsWith("eq.") ? String(row[column]) === filter.slice(3) : true,
    );
  const request = route.request();
  const method = request.method();
  const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
  const answer = (found: Row[]) =>
    route.fulfill({ status: method === "POST" ? 201 : 200, json: one ? found[0] : found });

  if (method === "GET" || method === "HEAD") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const asked = Number(url.searchParams.get("limit") ?? Infinity);
    return answer(rows.filter(matches).slice(offset, offset + Math.min(asked, MAX_ROWS)));
  }
  const body: unknown = request.postDataJSON();
  const clash = uniqueClash(table, rows, body, (row) => method === "PATCH" && matches(row));
  if (clash) return route.fulfill({ status: 409, json: clash });
  if (method === "POST") {
    backend.writes.push({ table, method, filters, body });
    // An upsert changes the row its conflict column matches, and adds the rest.
    const conflict = url.searchParams.get("on_conflict");
    const merge = (request.headers()["prefer"] ?? "").includes("resolution=merge-duplicates");
    if (conflict && merge) {
      const upserted = (Array.isArray(body) ? body : [body]).map((row: Row) => {
        const existing = rows.find((r) => r[conflict] === row[conflict]);
        if (existing) return Object.assign(existing, row);
        rows.push({ ...row });
        return row;
      });
      return answer(upserted);
    }
    const added = (Array.isArray(body) ? body : [body]).map((row: Row) => ({
      ...(table === "clients"
        ? {
            id: crypto.randomUUID(),
            facade_email: null,
            flag: null,
            created_at: new Date().toISOString(),
          }
        : {}),
      ...row,
    }));
    rows.push(...added);
    return answer(added);
  }
  if (method === "PATCH") {
    backend.writes.push({ table, method, filters, body });
    const changed = rows.filter(matches);
    for (const row of changed) Object.assign(row, body);
    return answer(changed);
  }
  return route.fulfill({ status: 405, json: { message: `${method} isn't faked` } });
}

// The database's unique Client name (supabase/migrations/*_clients.sql), refused as PostgREST
// does: a write giving a Client a name another Client already has, ignoring case and spacing as
// the database's index does. Nothing is recorded. `updating` is the rows a PATCH changes, which
// may keep their own name.
function uniqueClash(table: string, rows: Row[], body: unknown, updating: (row: Row) => boolean) {
  if (table !== "clients") return null;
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

// The index's expression, lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))).
function nameKey(name: unknown): string {
  return String(name).replace(/\s+/g, " ").trim().toLowerCase();
}
