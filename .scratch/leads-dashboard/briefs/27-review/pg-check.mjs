// Runs the repo's migrations on a real Postgres (PGlite) with Supabase's roles and auth.uid()
// stubbed, then checks the seed, the unique names, the two triggers and the backfills.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const db = new PGlite();
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`);

const call = (campaign, company, number, numberId, callId) =>
  JSON.stringify({ event: "user.call", timestamp: 1792254678, call: {
    call_id: callId, tracking_phone_number: number, tracking_number_id: numberId,
    company: { company_name: "X", company_id: company },
    campaign: { campaign_name: "Y", campaign_id: campaign } } });
const deliver = (payload) => db.query(
  `insert into public.callsling_deliveries (headers, body, payload) values ('{}', $1, $2::jsonb) returning id`, [payload, payload]);

for (const f of files) {
  // A delivery stored before the new migrations, for the backfills to find.
  if (f.startsWith("20261018120000")) {
    await deliver(call(13082853, 777, "+15550000001", 9001, 1));
    await deliver(call(13082853, 777, "+15550000001", 9001, 2));
  }
  try { await db.exec(readFileSync(join(dir, f), "utf8")); check(`migration ${f} applies`, true); }
  catch (e) { check(`migration ${f} applies`, false, e.message); }
}

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
check("11 Clients seeded", (await one("select count(*)::int n from public.clients")).n === 11);
const links = await one("select count(*)::int n, count(client_id)::int linked from public.callsling_companies");
check("11 companies seeded, all linked", links.n === 11 && links.linked === 11, JSON.stringify(links));
const art = await one(`select count(*)::int n from public.callsling_companies co join public.clients c on c.id = co.client_id where c.name = 'Art Electric & HVAC'`);
check("both Art companies link to one Client", art.n === 2);

check("backfill: company ID from an earlier delivery", (await one("select company_id from public.callsling_companies where campaign_id = '13082853'")).company_id === "777");
const nums = await db.query("select * from public.callsling_numbers");
check("backfill: number from earlier deliveries, once", nums.rows.length === 1, JSON.stringify(nums.rows));

await deliver(call(13082531, 555, "+15550000002", 9002, 3));
check("trigger: new delivery records company ID", (await one("select company_id from public.callsling_companies where campaign_id = '13082531'")).company_id === "555");
check("trigger: new delivery records its number", (await one("select count(*)::int n from public.callsling_numbers")).n === 2);
await deliver(call(13082531, 999, "+15550000002", 9002, 4));
check("trigger: a recorded company ID is never overwritten", (await one("select company_id from public.callsling_companies where campaign_id = '13082531'")).company_id === "555");
check("trigger: a repeated number is not added twice", (await one("select count(*)::int n from public.callsling_numbers")).n === 2);

for (const [name, payload] of [["not JSON object", '"just text"'], ["no call", '{"event":"user.sms"}'], ["null ids", '{"call":{"campaign":{"campaign_id":null}}}'], ["weird types", '{"call":{"campaign":{"campaign_id":[1]},"company":{"company_id":{"a":1}},"tracking_number_id":true}}']]) {
  try { await deliver(payload); check(`delivery still stored: ${name}`, true); }
  catch (e) { check(`delivery still stored: ${name}`, false, e.message); }
}
try { await db.query(`insert into public.callsling_deliveries (headers, body, payload) values ('{}', 'x', null)`); check("delivery still stored: null payload", true); }
catch (e) { check("delivery still stored: null payload", false, e.message); }
check("unknown campaign creates no company row", (await one("select count(*)::int n from public.callsling_companies")).n === 11);

for (const name of ["anderson plumbing", "  ANDERSON   Plumbing ", "Anderson\tPlumbing"]) {
  try { await db.query("insert into public.clients (name) values ($1)", [name]); check(`duplicate refused: ${JSON.stringify(name)}`, false, "accepted"); }
  catch (e) { check(`duplicate refused: ${JSON.stringify(name)}`, e.code === "23505", e.code); }
}
try { await db.query("insert into public.clients (name) values ('Gutter Co')"); check("a new name is accepted", true); }
catch (e) { check("a new name is accepted", false, e.message); }
try { await db.query("insert into public.clients (name) values ('   ')"); check("blank name refused", false, "accepted"); }
catch (e) { check("blank name refused", true, e.code); }

const grants = await db.query(`select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) p
  from information_schema.role_table_grants where table_schema = 'public'
  and table_name in ('clients','callsling_companies','callsling_numbers') and grantee in ('anon','authenticated')
  group by 1,2 order by 1,2`);
check("grants: authenticated only, select/insert/update", grants.rows.every((r) => r.grantee === "authenticated" && r.p === "INSERT,SELECT,UPDATE") && grants.rows.length === 3, JSON.stringify(grants.rows));
const rls = await db.query(`select relname, relrowsecurity from pg_class where relname in ('clients','callsling_companies','callsling_numbers')`);
check("RLS on all three tables", rls.rows.length === 3 && rls.rows.every((r) => r.relrowsecurity));

console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
