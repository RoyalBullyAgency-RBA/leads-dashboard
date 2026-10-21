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
// - the contact config tables are read-only from the browser: `authenticated` may read them and
//   is granted no write (#52, #53, #56). Rows are written by Claude's data step only;
// - the Global settings hold one row at most (#56).
//
// Supabase grants every new public table to anon and authenticated by default. The stub does so
// for authenticated, so a read-only table whose migration forgets to revoke the writes fails here
// as it would be writable live. (Not yet for anon: the two 2026-10-17 CallSling tables never
// revoked anon's default grants, and RLS is what keeps anon out of them.)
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
  alter default privileges in schema public grant all on tables to authenticated, service_role;
`);

// Contact config, read-only until editing exists in the app (#52).
const READ_ONLY = ["client_contacts", "global_settings"];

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
