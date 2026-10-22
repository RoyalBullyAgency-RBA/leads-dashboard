// Applies every migration in supabase/migrations, in order, to a throwaway Postgres (PGlite, in
// memory) and checks the rules the app relies on. Run with `npm run check:migrations`; CI runs it
// on every push. Supabase's roles and auth.uid() are stubbed, so nothing here reaches Lovable Cloud.
// Added after the #27 review (2026-10-18): its migrations could only be checked by reading them.
//
// Rules checked:
// - every migration applies;
// - every public table has row-level security, and the anon role is granted nothing on it;
// - a CallSling delivery is always stored, whatever its payload: triggers on that table may
//   enrich other rows but must never refuse the delivery (#30, #32);
// - a CallSling API row is always stored, whatever its payload, and storing the same rows again
//   stores nothing; a stored one is never changed or removed (#68);
// - the contact config tables, the API rows and the webhook deliveries are read-only from the
//   browser: `authenticated` may read them and is granted no write (#52, #53, #56, #68, #84).
//   Contact rows are written by Claude's data step only, API rows and deliveries by the edge
//   functions;
// - the CallSling connection row isn't readable at all: the browser reads its status through
//   callsling_connection_status() (#84);
// - `authenticated` may TRUNCATE or DELETE no public table: the browser removes nothing, and
//   row-level security doesn't cover TRUNCATE (#84);
// - the Global settings hold one row at most (#56);
// - the sync's state is read-only from the browser, and its tickets aren't readable at all; a
//   ticket is good once (#69);
// - a tracking number or company the sync reads that the app lacks is added, and one the app has
//   keeps what it has, its Client above all (#69).
//
// Supabase grants every new public table to anon and authenticated by default, and the stub does
// the same. So a table whose migration forgets to revoke anon's grants fails here, and a read-only
// table whose migration forgets to revoke the writes fails as it would be writable live (#63: the
// two 2026-10-17 CallSling tables had kept anon's grants until *_callsling_tables_revoke_anon.sql).
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = "supabase/migrations";
const failures = [];
const fail = (message) => failures.push(message);

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`);

// Contact config, read-only until editing exists in the app (#52), and CallSling's API rows (#68).
// The sync's state (#69) and the webhook deliveries (#84) are written by the edge functions alone.
const READ_ONLY = [
  "client_contacts",
  "global_settings",
  "callsling_api_rows",
  "callsling_sync",
  "callsling_deliveries",
];
// No browser reads these.
const HIDDEN = ["callsling_sync_tickets", "callsling_connection"];

for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  try {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  } catch (error) {
    fail(`${file} doesn't apply: ${error.message}`);
    break; // later migrations build on this one
  }
}

if (failures.length === 0) {
  const tables = await db.query(
    `select c.relname as name, c.relrowsecurity as rls from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'`,
  );
  for (const { name, rls } of tables.rows)
    if (!rls) fail(`public.${name} has no row-level security`);

  const anon = await db.query(
    `select table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon'`,
  );
  for (const { table_name, privilege_type } of anon.rows)
    fail(`anon is granted ${privilege_type} on public.${table_name}`);

  for (const { name } of tables.rows)
    for (const privilege of ["TRUNCATE", "DELETE"]) {
      const { rows } = await db.query(
        `select has_table_privilege('authenticated', $1, $2) as allowed`,
        [`public.${name}`, privilege],
      );
      if (rows[0].allowed) fail(`authenticated can ${privilege} public.${name}`);
    }

  const names = new Set(tables.rows.map((t) => t.name));
  for (const table of READ_ONLY) {
    if (!names.has(table)) {
      fail(`public.${table} doesn't exist`);
      continue;
    }
    // What authenticated can actually do, including through a grant to PUBLIC (review of #53).
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
      const { rows } = await db.query(
        `select has_table_privilege('authenticated', $1, $2) as allowed`,
        [`public.${table}`, privilege],
      );
      const allowed = rows[0].allowed;
      if (privilege === "SELECT" && !allowed) fail(`authenticated can't read public.${table}`);
      if (privilege !== "SELECT" && allowed)
        fail(`authenticated can ${privilege} public.${table}, which is read-only`);
    }
  }

  for (const table of HIDDEN) {
    const { rows } = await db.query(
      `select bool_or(has_table_privilege('authenticated', $1, p)) as allowed
       from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p`,
      [`public.${table}`],
    );
    if (rows[0].allowed) fail(`authenticated has a privilege on public.${table}`);
  }

  const call = {
    event: "user.call",
    timestamp: 1792254678,
    call: {
      call_id: 1,
      tracking_phone_number: "+15550000001",
      tracking_number_id: 9001,
      company: { company_name: "Made-up Co", company_id: 777 },
      campaign: { campaign_name: "Made-up campaign", campaign_id: 13082853 },
    },
  };
  const payloads = {
    "a call": call,
    "the same call again": call,
    "not an object": "just text",
    "no call": { event: "user.sms" },
    "empty ids": { call: { campaign: { campaign_id: null }, company: {} } },
    "odd types": {
      call: {
        campaign: { campaign_id: [1] },
        company: { company_id: { a: 1 } },
        tracking_number_id: true,
      },
    },
    "no payload": null,
  };
  for (const [name, payload] of Object.entries(payloads)) {
    const json = payload === null ? null : JSON.stringify(payload);
    try {
      await db.query(
        `insert into public.callsling_deliveries (headers, body, payload) values ('{}', $1, $2::jsonb)`,
        [json ?? "", json],
      );
    } catch (error) {
      fail(`a delivery with ${name} was refused: ${error.message}`);
    }
  }

  // Every API row is stored, however odd; the same rows a second time store nothing (#68).
  const apiRows = [
    ["call", "1", { call_id: 1, call_status: "completed" }],
    ["call", "1", { call_id: 1, call_status: "Missed" }],
    ["text", "7", "just text"],
    ["company", null, { company_name: "No id" }],
    ["campaign", "", []],
    ["tracking_number", "9", null],
  ].map(([kind, callsling_id, payload]) => ({
    kind,
    callsling_id,
    feed: "history",
    read_at: "2026-10-20T18:08:49Z",
    body: JSON.stringify(payload),
    payload,
  }));
  const storeApiRows = async () =>
    (
      await db.query(`select public.store_callsling_api_rows($1::jsonb) as stored`, [
        JSON.stringify(apiRows),
      ])
    ).rows[0].stored;
  try {
    const first = await storeApiRows();
    if (first !== apiRows.length)
      fail(`store_callsling_api_rows stored ${first} of ${apiRows.length} API rows`);
    const again = await storeApiRows();
    if (again !== 0) fail(`storing the same API rows again stored ${again}`);
  } catch (error) {
    fail(`an API row was refused: ${error.message}`);
  }
  for (const change of [
    "update public.callsling_api_rows set feed = 'sync'",
    "delete from public.callsling_api_rows",
    "truncate public.callsling_api_rows",
  ]) {
    try {
      await db.query(change);
      fail(`a stored API row was changed: ${change}`);
    } catch {
      // refused, as it should be
    }
  }

  // The sync's daily read adds tracking numbers and companies the app lacks, and changes nothing
  // the app already has (#69). Company 43639 (Drainiacz) is seeded and linked to its Client.
  const linked = async () =>
    (
      await db.query(
        `select company_name, client_id from public.callsling_companies where company_id = '43639'`,
      )
    ).rows[0];
  const before = await linked();
  const synced = [
    ["company", "990001", { company_id: "990001", company_name: "Made-up Co" }],
    ["company", "43639", { company_id: "43639", company_name: "Renamed in CallSling" }],
    [
      "tracking_number",
      "990002",
      { tracking_number_id: 990002, tracking_phone_number: "+15550000002", company_id: 990001 },
    ],
    [
      "tracking_number",
      "20172946",
      { tracking_number_id: 20172946, tracking_phone_number: "+15550000003", company_id: 990001 },
    ],
  ].map(([kind, callsling_id, payload]) => ({
    kind,
    callsling_id,
    feed: "sync",
    read_at: "2026-10-22T15:00:00Z",
    body: JSON.stringify(payload),
    payload,
  }));
  try {
    await db.query(`select public.store_callsling_api_rows($1::jsonb)`, [JSON.stringify(synced)]);
    const company = await db.query(
      `select client_id from public.callsling_companies where company_id = '990001'`,
    );
    if (company.rows.length !== 1 || company.rows[0].client_id !== null)
      fail("a company the sync read wasn't added as Not assigned");
    const after = await linked();
    if (!before?.client_id || JSON.stringify(after) !== JSON.stringify(before))
      fail("the sync changed a company the app already had");
    const numbers = await db.query(
      `select tracking_number_id, phone_number, company_id from public.callsling_numbers
       where tracking_number_id in ('990002', '20172946') order by tracking_number_id`,
    );
    const got = JSON.stringify(
      numbers.rows.map((n) => [n.tracking_number_id, n.phone_number, n.company_id]),
    );
    const want = JSON.stringify([
      ["20172946", "+14694092082", "43639"],
      ["990002", "+15550000002", "990001"],
    ]);
    if (got !== want) fail(`the sync's tracking numbers were recorded as ${got}, not ${want}`);
  } catch (error) {
    fail(`the sync's tracking numbers and companies were refused: ${error.message}`);
  }

  // A ticket the timer issues starts the sync once (#69).
  try {
    const ticket = (await db.query(`select public.issue_callsling_sync_ticket() as t`)).rows[0].t;
    const redeem = async (t) =>
      (await db.query(`select public.redeem_callsling_sync_ticket($1) as ok`, [t])).rows[0].ok;
    if (!(await redeem(ticket))) fail("a ticket the timer issued was refused");
    if (await redeem(ticket)) fail("a ticket was taken twice");
    if (await redeem("made-up")) fail("a ticket the timer didn't issue was taken");
  } catch (error) {
    fail(`the sync's tickets failed: ${error.message}`);
  }

  // "Global" is one set of settings, so a second row is refused, whatever its id.
  const globalRow = (id) =>
    `insert into public.global_settings (id, client_contacts_version, client_contacts_date)
     values (${id}, 43, '2026-10-18')`;
  try {
    await db.query(globalRow("default"));
  } catch (error) {
    fail(`public.global_settings refused its first row: ${error.message}`);
  }
  for (const id of ["default", "false"]) {
    try {
      await db.query(globalRow(id));
      fail(`public.global_settings took a second row (id ${id})`);
    } catch {
      // refused, as it should be
    }
  }
}

if (failures.length) {
  console.error(`check-migrations: ${failures.length} problem(s)\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("check-migrations: every migration applies, and every rule holds.");
