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
// - the contact config tables and the API rows are read-only from the browser: `authenticated`
//   may read them and is granted no write (#52, #53, #56, #68). Contact rows are written by
//   Claude's data step only, API rows by the edge functions;
// - the Global settings hold one row at most (#56).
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
const READ_ONLY = ["client_contacts", "global_settings", "callsling_api_rows"];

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
