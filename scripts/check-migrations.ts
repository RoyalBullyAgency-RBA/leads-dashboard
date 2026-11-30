// Supabase grants every new public table to anon and authenticated by default; the stub does the
// same.
import { PGlite, type Results } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const dir = process.argv[2] ?? "supabase/migrations";
const failures: string[] = [];
const fail = (message: string) => failures.push(message);
// PGlite throws its errors as Errors.
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const db = new PGlite();

const columnsOf = (value: unknown) =>
  typeof value === "object" && value !== null ? Object.keys(value).sort().join(", ") : "";
/**
 * A query's rows, each parsed by `row`: PGlite hands every row back untyped. Every column a row
 * comes back with must come out of the parse, so a schema can't hide a column a migration added:
 * name every column, or use `.passthrough()`.
 */
const rowsOf = <Row extends z.ZodTypeAny>(row: Row, result: Results<unknown>): z.output<Row>[] => {
  const rows = z.array(row).parse(result.rows);
  rows.forEach((parsed: unknown, index) => {
    const before = columnsOf(result.rows[index]);
    const after = columnsOf(parsed);
    if (before !== after)
      throw new Error(`a query returned columns (${before}), its schema read (${after})`);
  });
  return rows;
};
/** A query's first row, parsed by `row`, for a query that always returns one, such as a count. */
const firstOf = <Row extends z.ZodTypeAny>(row: Row, result: Results<unknown>): z.output<Row> => {
  const [first] = rowsOf(row, result);
  if (first === undefined) throw new Error("a query that always returns a row returned none");
  return first;
};
/** The rows `sql` returns, each parsed by `row`. */
const select = async <Row extends z.ZodTypeAny>(row: Row, sql: string, params?: unknown[]) =>
  rowsOf(row, await db.query(sql, params));
/** The first row `sql` returns, parsed by `row`, for a query that always returns one. */
const selectFirst = async <Row extends z.ZodTypeAny>(row: Row, sql: string, params?: unknown[]) =>
  firstOf(row, await db.query(sql, params));
const allowed = z.object({ allowed: z.boolean() });
const count = z.object({ n: z.number() });
const storedCount = z.object({ stored: z.number() });
const callId = z.object({ call_id: z.string() });
const newId = z.object({ id: z.string() });
const maybeText = z.string().nullable();
/** A History entry, as public.config_changes holds it. */
const entry = z.object({
  change: z.string(),
  field: maybeText,
  before: maybeText,
  after: maybeText,
  changed_by: maybeText,
});
const clientEntry = entry.extend({ client_id: maybeText });
/** A recipient, in the order the checks select its columns. */
const recipientRow = z.object({
  name: z.string(),
  how: z.string(),
  address: z.string(),
  channels: z.array(z.string()),
  switched_on: z.boolean(),
});
/** A row of public.health, as the checks of its messages read it. */
const healthRow = z.object({ status: z.string(), message: maybeText });
/** The newest History entry's id, to read the entries written after it. */
const newestEntry = async () =>
  (
    await selectFirst(
      z.object({ id: z.number().nullable() }),
      `select max(id) as id from public.config_changes`,
    )
  ).id;
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  -- As Supabase defines them: the signed-in user's claims, none outside a request, and their id.
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  -- The accounts, as much of Supabase's table as the staff list refers to (#241).
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`);

const READ_ONLY = [
  "global_settings",
  "config_changes",
  "callsling_api_rows",
  "callsling_sync",
  "callsling_deliveries",
  "callsling_recordings",
  "health",
  "health_changes",
  "jobs",
];
const DELETABLE = [
  "client_contacts",
  "client_domains",
  "recipients",
  "global_recipients_off",
  "staff",
];
const HIDDEN = [
  "callsling_sync_tickets",
  "callsling_connection",
  "callsling_recording_tries",
  "client_recipient_added",
  "jobs_crm_keys",
];

const STAFF_USER = "00000000-0000-4000-8000-0000000005af";
const STAFF_FUNCTIONS = {
  "jobs_crm_key_set(uuid)": `select * from public.jobs_crm_key_set('00000000-0000-0000-0000-000000000122')`,
  "set_jobs_crm_key(uuid,text)": `select * from public.set_jobs_crm_key('00000000-0000-0000-0000-000000000122', 'k')`,
  "remove_jobs_crm_key(uuid)": `select public.remove_jobs_crm_key('00000000-0000-0000-0000-000000000122')`,
};

// Rows put in just before a migration runs, as they were live.
const BEFORE = {
  "_callsling_recordings_gone.sql": `
    insert into public.callsling_recordings
      (call_id, recording_url, queued_at, attempts, last_tried_at, last_error)
    values
      ('960001', 'https://callsling.com/recording-960001', now() - interval '2 days', 7, now(),
       'CallSling''s audio file answered HTTP 404.'),
      ('960002', 'https://callsling.com/recording-960002', now() - interval '1 hour', 3, now(),
       'CallSling''s audio file answered HTTP 404.'),
      ('960003', 'https://callsling.com/recording-960003', now() - interval '2 days', 2, now(),
       'CallSling''s recording page answered HTTP 404.'),
      ('960004', 'https://callsling.com/recording-960004', now() - interval '2 days', 7, now(),
       'CallSling''s recording page has no audio player.')`,
  "_global_recipients.sql": `
    insert into public.global_settings (forward_to, origin, origin_date)
    values ('{michael@agency.example}', 'server read', '2026-10-29')`,
  "_client_recipients.sql": `
    insert into public.clients (id, name)
    values ('00000000-0000-0000-0000-00000000e116', 'Own email before the list');
    insert into public.client_contacts (client_id, kind, value)
    values ('00000000-0000-0000-0000-00000000e116', 'own_email', 'owner@e116.example');
    insert into public.clients (id, name)
    values ('00000000-0000-0000-0000-00000000c116', 'Own email and a recipient before the list');
    insert into public.recipients (client_id, name, how, address, channels)
    values ('00000000-0000-0000-0000-00000000c116', 'Office', 'text', '(214) 555-0162', '{text}');
    insert into public.client_contacts (client_id, kind, value)
    values ('00000000-0000-0000-0000-00000000c116', 'own_email', 'owner@c116.example');
    insert into public.clients (id, name)
    values ('00000000-0000-0000-0000-0000000bf116', 'First Own email not an address');
    insert into public.client_contacts (client_id, kind, value, created_at)
    values
      ('00000000-0000-0000-0000-0000000bf116', 'own_email', 'owner.bf116.example',
       now() - interval '1 day'),
      ('00000000-0000-0000-0000-0000000bf116', 'own_email', 'owner@bf116.example', now())`,
};

for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  try {
    for (const [suffix, sql] of Object.entries(BEFORE))
      if (file.endsWith(suffix)) await db.exec(sql);
    await db.exec(readFileSync(join(dir, file), "utf8"));
  } catch (error) {
    fail(`${file} doesn't apply: ${messageOf(error)}`);
    break;
  }
}

if (failures.length === 0) {
  const tables = await select(
    z.object({ name: z.string(), rls: z.boolean() }),
    `select c.relname as name, c.relrowsecurity as rls from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'`,
  );
  for (const { name, rls } of tables) if (!rls) fail(`public.${name} has no row-level security`);

  const anon = await select(
    z.object({
      name: z.string(),
      privilege: z.string(),
      on_table: z.boolean(),
      on_column: z.boolean(),
    }),
    `select c.relname as name, p as privilege,
       has_table_privilege('anon', c.oid, p) as on_table,
       p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
         and has_any_column_privilege('anon', c.oid, p) as on_column
     from pg_class c join pg_namespace n on n.oid = c.relnamespace,
       unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')`,
  );
  for (const { name, privilege, on_table, on_column } of anon)
    if (on_table) fail(`anon can ${privilege} public.${name}`);
    else if (on_column) fail(`anon can ${privilege} a column of public.${name}`);

  for (const { name } of tables)
    for (const privilege of ["TRUNCATE", "DELETE"]) {
      if (privilege === "DELETE" && DELETABLE.includes(name)) continue;
      const row = await selectFirst(
        allowed,
        `select has_table_privilege('authenticated', $1, $2) as allowed`,
        [`public.${name}`, privilege],
      );
      if (row.allowed) fail(`authenticated can ${privilege} public.${name}`);
    }

  const names = new Set(tables.map((t) => t.name));
  for (const table of READ_ONLY) {
    if (!names.has(table)) {
      fail(`public.${table} doesn't exist`);
      continue;
    }
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
      const row = await selectFirst(
        allowed,
        `select has_table_privilege('authenticated', $1, $2) as allowed`,
        [`public.${table}`, privilege],
      );
      if (privilege === "SELECT" && !row.allowed) fail(`authenticated can't read public.${table}`);
      if (privilege !== "SELECT" && row.allowed)
        fail(`authenticated can ${privilege} public.${table}, which is read-only`);
    }
  }

  for (const table of HIDDEN) {
    if (!names.has(table)) {
      fail(`public.${table} doesn't exist`);
      continue;
    }
    const row = await selectFirst(
      allowed,
      `select bool_or(has_table_privilege('authenticated', $1, p)) as allowed
       from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p`,
      [`public.${table}`],
    );
    if (row.allowed) fail(`authenticated has a privilege on public.${table}`);
  }

  const connection = await select(
    z.object({ column_name: z.string() }),
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'callsling_connection' order by column_name`,
  );
  const columns = connection.map((c) => c.column_name).join(", ");
  if (columns !== "id, last_refused_at, last_refused_reason")
    fail(`public.callsling_connection has ${columns}, not just the last refused delivery`);
  const statusFunction = await selectFirst(
    z.object({ found: z.boolean() }),
    `select to_regprocedure('public.callsling_connection_status()') is not null as found`,
  );
  if (statusFunction.found) fail("public.callsling_connection_status() still exists");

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
  // A trigger returning null drops the row without an error, so rows are counted.
  const deliveries = async () =>
    (await selectFirst(count, `select count(*)::int as n from public.callsling_deliveries`)).n;
  for (const [name, payload] of Object.entries(payloads)) {
    const json = payload === null ? null : JSON.stringify(payload);
    try {
      const deliveriesBefore = await deliveries();
      await db.query(
        `insert into public.callsling_deliveries (headers, body, payload) values ('{}', $1, $2::jsonb)`,
        [json ?? "", json],
      );
      if ((await deliveries()) !== deliveriesBefore + 1)
        fail(`a delivery with ${name} wasn't stored`);
    } catch (error) {
      fail(`a delivery with ${name} was refused: ${messageOf(error)}`);
    }
  }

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
  const apiRowCount = async () =>
    (await selectFirst(count, `select count(*)::int as n from public.callsling_api_rows`)).n;
  const storeApiRows = async (rows: object[]) => {
    const rowsBefore = await apiRowCount();
    const reported = (
      await selectFirst(
        storedCount,
        `select public.store_callsling_api_rows($1::jsonb) as stored`,
        [JSON.stringify(rows)],
      )
    ).stored;
    const added = (await apiRowCount()) - rowsBefore;
    if (added !== reported)
      fail(
        `store_callsling_api_rows reported ${String(reported)} row(s) stored, but ${String(added)} were`,
      );
    return added;
  };
  try {
    const first = await storeApiRows(apiRows);
    if (first !== apiRows.length)
      fail(
        `store_callsling_api_rows stored ${String(first)} of ${String(apiRows.length)} API rows`,
      );
    const again = await storeApiRows(apiRows);
    if (again !== 0) fail(`storing the same API rows again stored ${String(again)}`);
  } catch (error) {
    fail(`an API row was refused: ${messageOf(error)}`);
  }

  // jsonb can't hold a NUL, so these differ in body but not in payload.
  const NUL = "\u0000";
  const REPLACEMENT = "\uFFFD";
  const textRow = (id: string, text: string, readAt: string) => ({
    kind: "text",
    callsling_id: id,
    feed: "sync",
    read_at: readAt,
    body: JSON.stringify({ text_id: id, text_body: text }),
    payload: { text_id: id, text_body: text.replaceAll(NUL, REPLACEMENT) },
  });
  try {
    const sameRead = await storeApiRows([
      textRow("1470", `a${NUL}b`, "2026-11-05T10:00:00Z"),
      textRow("1470", `a${REPLACEMENT}b`, "2026-11-05T10:00:00Z"),
    ]);
    if (sameRead !== 2)
      fail(`two bodies with the same payload, read at once, stored ${String(sameRead)} of 2`);
    await storeApiRows([textRow("1471", `a${REPLACEMENT}b`, "2026-11-05T10:00:00Z")]);
    const changed = await storeApiRows([textRow("1471", `a${NUL}b`, "2026-11-05T10:15:00Z")]);
    if (changed !== 1)
      fail(
        `a body changed since the read before it, with the same payload, stored ${String(changed)} of 1`,
      );
    const unchanged = await storeApiRows([
      textRow("1471", `a${NUL}b`, "2026-11-05T10:30:00Z"),
      textRow("1471", `a${NUL}b`, "2026-11-05T10:15:00Z"),
    ]);
    if (unchanged !== 0) fail(`a body the same as the one before it stored ${String(unchanged)}`);
  } catch (error) {
    fail(`an API row was refused: ${messageOf(error)}`);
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

  const linked = async () =>
    (
      await select(
        z.object({ company_name: z.string(), client_id: z.string().nullable() }),
        `select company_name, client_id from public.callsling_companies where company_id = '43639'`,
      )
    )[0];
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
    const syncedCompany = await select(
      z.object({ client_id: z.string().nullable() }),
      `select client_id from public.callsling_companies where company_id = '990001'`,
    );
    if (syncedCompany.length !== 1 || syncedCompany[0]?.client_id !== null)
      fail("a company the sync read wasn't added as Not assigned");
    const after = await linked();
    if (
      before?.client_id === undefined ||
      before.client_id === null ||
      JSON.stringify(after) !== JSON.stringify(before)
    )
      fail("the sync changed a company the app already had");
    const numbers = await select(
      z.object({
        tracking_number_id: z.string(),
        phone_number: z.string(),
        company_id: z.string().nullable(),
      }),
      `select tracking_number_id, phone_number, company_id from public.callsling_numbers
       where tracking_number_id in ('990002', '20172946') order by tracking_number_id`,
    );
    const got = JSON.stringify(
      numbers.map((n) => [n.tracking_number_id, n.phone_number, n.company_id]),
    );
    const want = JSON.stringify([
      ["20172946", "+14694092082", "43639"],
      ["990002", "+15550000002", "990001"],
    ]);
    if (got !== want) fail(`the sync's tracking numbers were recorded as ${got}, not ${want}`);
  } catch (error) {
    fail(`the sync's tracking numbers and companies were refused: ${messageOf(error)}`);
  }

  try {
    const ticket = (
      await selectFirst(
        z.object({ t: z.string() }),
        `select public.issue_callsling_sync_ticket() as t`,
      )
    ).t;
    const redeem = async (t: string) =>
      (
        await selectFirst(
          z.object({ ok: z.boolean() }),
          `select public.redeem_callsling_sync_ticket($1) as ok`,
          [t],
        )
      ).ok;
    if (!(await redeem(ticket))) fail("a ticket the timer issued was refused");
    if (await redeem(ticket)) fail("a ticket was taken twice");
    if (await redeem("made-up")) fail("a ticket the timer didn't issue was taken");
  } catch (error) {
    fail(`the sync's tickets failed: ${messageOf(error)}`);
  }

  try {
    const claim = async () =>
      (
        await select(
          z.object({ daily_first: z.unknown() }).passthrough(),
          `select * from public.claim_callsling_sync(300)`,
        )
      )[0];
    const held = await claim();
    if (!held) fail("the first run couldn't claim the sync's state");
    else if (!("recent_cycle" in held) || held.daily_first !== false)
      fail(`a run claimed ${JSON.stringify(held)}, without recent_cycle, or daily_first not false`);
    if (await claim()) fail("a second run claimed the sync's state while the first held it");
    await db.query(`update public.callsling_sync set running_until = null where id`);
  } catch (error) {
    fail(`claiming the sync's state failed: ${messageOf(error)}`);
  }

  const callRow = (id: string | null, payload: object) => ({
    kind: "call",
    callsling_id: id,
    feed: "sync",
    read_at: "2026-10-22T20:00:00Z",
    body: JSON.stringify(payload),
    payload,
  });
  const recordingCalls = [
    callRow("880001", { call_id: 880001, recording_url: "https://callsling.com/recording-880001" }),
    callRow("880001", {
      call_id: 880001,
      call_status: "completed",
      recording_url: "https://callsling.com/recording-880001",
    }),
    callRow("880002", { call_id: 880002, recording_url: "" }),
    callRow("880003", { call_id: 880003, recording_url: { odd: true } }),
    callRow(null, { recording_url: "https://callsling.com/recording-0" }),
  ];
  try {
    const storedCalls = (
      await selectFirst(
        storedCount,
        `select public.store_callsling_api_rows($1::jsonb) as stored`,
        [JSON.stringify(recordingCalls)],
      )
    ).stored;
    if (storedCalls !== recordingCalls.length)
      fail(
        `a call naming a recording wasn't stored: ${String(storedCalls)} of ${String(recordingCalls.length)}`,
      );
    const queue = await select(
      z.object({ call_id: z.string(), recording_url: z.string() }),
      `select call_id, recording_url from public.callsling_recordings
       where call_id like '88000%' order by call_id`,
    );
    const got = JSON.stringify(queue.map((r) => [r.call_id, r.recording_url]));
    const want = JSON.stringify([["880001", "https://callsling.com/recording-880001"]]);
    if (got !== want) fail(`the recordings queue holds ${got}, not ${want}`);

    const claim = async () =>
      (
        await select(callId.passthrough(), `select * from public.claim_callsling_recording(300)`)
      ).map((r) => r.call_id);
    const first = await claim();
    if (!first.includes("880001")) fail(`a queued recording wasn't handed out: ${String(first)}`);
    if ((await claim()).includes("880001")) fail("a recording was handed to two runs at once");
    await db.query(
      `update public.callsling_recordings set claimed_until = null, last_error = 'HTTP 404'
       where call_id = '880001'`,
    );
    if ((await claim()).includes("880001"))
      fail("a recording that just failed was handed out again at once");
    const claimNow = async () =>
      (
        await select(
          callId.passthrough(),
          `select * from public.claim_callsling_recording(300, true)`,
        )
      ).map((r) => r.call_id);
    const handedNow: string[] = [];
    for (let batch = await claimNow(); batch.length > 0; batch = await claimNow())
      handedNow.push(...batch);
    if (!handedNow.includes("880001"))
      fail(`"Check now" wasn't handed a recording waiting out its retry delay`);
    if ((await claimNow()).includes("880001"))
      fail(`"Check now" was handed a recording another run holds`);
  } catch (error) {
    fail(`the recordings queue failed: ${messageOf(error)}`);
  }

  try {
    const record = (results: object[]) =>
      db.query(`select public.record_health($1::jsonb)`, [JSON.stringify(results)]);
    const row = async (healthKey: string) =>
      (
        await select(
          z.object({
            status: z.string(),
            failing_since: z.date().nullable(),
            message: z.string().nullable(),
          }),
          `select status, failing_since, message from public.health
           where system = 'made-up' and key = $1`,
          [healthKey],
        )
      )[0];
    const changes = async (healthKey: string) =>
      (
        await select(
          z.object({ from_status: z.string().nullable(), to_status: z.string() }),
          `select from_status, to_status from public.health_changes
           where system = 'made-up' and key = $1 order by id`,
          [healthKey],
        )
      ).map((c) => `${c.from_status ?? "-"}>${c.to_status}`);
    const result = (healthKey: string, status: string, message = status) => ({
      system: "made-up",
      key: healthKey,
      status,
      message,
    });

    await record([result("a", "ok")]);
    await record([result("a", "ok", "still ok")]);
    if ((await row("a"))?.message !== "still ok")
      fail("record_health didn't keep the latest result");
    await record([result("a", "failed", "down")]);
    const since = (await row("a"))?.failing_since;
    if (!since) fail("a failed row has no failing-since time");
    await db.query(`update public.health set failing_since = '2026-10-01T00:00:00Z'
                    where system = 'made-up' and key = 'a'`);
    await record([result("a", "failed", "still down")]);
    if ((await row("a"))?.failing_since?.toISOString() !== "2026-10-01T00:00:00.000Z")
      fail("a row that stayed failed lost its failing-since time");
    await record([result("a", "not-reached"), result("b", "info")]);
    if ((await row("a"))?.failing_since !== null)
      fail("a row that left failed kept its failing-since time");
    const got = JSON.stringify(await changes("a"));
    const want = JSON.stringify(["->ok", "ok>failed", "failed>not-reached"]);
    if (got !== want) fail(`Health logged ${got} for a row, not ${want}`);
    if ((await changes("b")).length !== 1) fail("a row's first result wasn't logged");

    for (const change of [
      "update public.health_changes set to_status = 'ok'",
      "delete from public.health_changes",
      "truncate public.health_changes",
    ]) {
      try {
        await db.query(change);
        fail(`a logged Health change was altered: ${change}`);
      } catch {
        // refused, as it should be
      }
    }
  } catch (error) {
    fail(`Health's results failed: ${messageOf(error)}`);
  }

  try {
    const check = async () => {
      await db.query(`select public.check_callsling_health()`);
      const healthRows = await select(
        healthRow.extend({ key: z.string() }),
        `select key, status, message from public.health where system = 'callsling'`,
      );
      return Object.fromEntries(healthRows.map((r) => [r.key, r]));
    };
    const lastRun = (
      minutesAgo: number,
      outcome: string | null,
      message = "Read 4 pages: 7 rows, 1 new or changed.",
    ) =>
      db.query(
        `update public.callsling_sync
           set last_run_started_at = now() - make_interval(mins => $1) - interval '40 seconds',
               last_run_ended_at = now() - make_interval(mins => $1),
               last_run_outcome = $2, last_run_message = $3
         where id`,
        [minutesAgo, outcome, message],
      );
    const expectRow = (
      healthRows: Record<string, { status: string; message: string | null } | undefined>,
      healthKey: string,
      status: string,
      text: string,
      when: string,
    ) => {
      const found = healthRows[healthKey];
      if (found?.status !== status || found.message?.includes(text) !== true)
        fail(
          `Health's ${healthKey} row ${when} is ${JSON.stringify(found)}, not ${status} with "${text}"`,
        );
    };

    await db.query(`delete from public.callsling_deliveries`);
    let rows = await check();
    expectRow(rows, "sync", "failed", "never run", "before any run");
    expectRow(rows, "webhook", "info", "Nothing received yet.", "before any delivery");
    expectRow(rows, "refused-deliveries", "ok", "None refused.", "before any refusal");

    await lastRun(10, "done");
    rows = await check();
    expectRow(rows, "sync", "ok", "Read 4 pages: 7 rows, 1 new or changed.", "after a run");
    await lastRun(10, "rate-limited", "CallSling's rate limit");
    expectRow(await check(), "sync", "warn", "CallSling's rate limit", "after a rate limit");
    await lastRun(10, "failed", "orders wasn't stored: disk full");
    expectRow(await check(), "sync", "failed", "disk full", "after a failed run");
    await lastRun(50, "done");
    expectRow(await check(), "sync", "failed", "timer may have stopped", "45 minutes after a run");

    await db.query(`select public.record_health($1::jsonb)`, [
      JSON.stringify([
        { system: "callsling", key: "server", status: "ok", message: "fine" },
        {
          system: "callsling",
          key: "allowlist",
          status: "failed",
          message: "IP is not authorized",
        },
      ]),
    ]);
    await lastRun(10, "failed", "CallSling answered 403: Your server IP is not authorized");
    expectRow(
      await check(),
      "sync",
      "not-reached",
      "Not reached: CallSling's allowlist failed first.",
      "after a failed run the chain shows",
    );
    await db.query(
      `update public.health set checked_at = now() - interval '1 hour'
       where system = 'callsling' and key = 'allowlist'`,
    );
    await lastRun(10, "failed", "orders wasn't stored: disk full");
    expectRow(
      await check(),
      "sync",
      "failed",
      "disk full",
      "after a failed run an older chain failure didn't cause",
    );

    await db.query(
      `insert into public.callsling_deliveries (received_at, headers, body)
       values (now() - interval '2 hours', '{}', '')`,
    );
    await db.query(
      `update public.callsling_connection
         set last_refused_at = now() - interval '1 hour',
             last_refused_reason = 'Signature does not match the key set in Lovable'
       where id`,
    );
    rows = await check();
    expectRow(rows, "webhook", "info", "Last delivery 20", "after a delivery");
    expectRow(rows, "refused-deliveries", "warn", "Signature does not match", "after a refusal");
    await db.query(
      `insert into public.callsling_deliveries (received_at, headers, body) values (now(), '{}', '')`,
    );
    expectRow(await check(), "refused-deliveries", "ok", "None refused since", "after a delivery");
  } catch (error) {
    fail(`Health's database check failed: ${messageOf(error)}`);
  }

  try {
    const recordingsRow = async () => {
      await db.query(`select public.record_callsling_recordings_health()`);
      return (
        await select(
          healthRow,
          `select status, message from public.health where system = 'callsling' and key = 'recordings'`,
        )
      )[0];
    };
    const expectRecordings = async (status: string, text: string, when: string) => {
      const row = await recordingsRow();
      if (row?.status !== status || row.message?.includes(text) !== true)
        fail(
          `Health's recordings row ${when} is ${JSON.stringify(row)}, not ${status} with "${text}"`,
        );
    };
    const backfilled = (
      await select(
        callId,
        `select call_id from public.callsling_recordings
         where call_id like '96000%' and gone_at is not null order by call_id`,
      )
    ).map((r) => r.call_id);
    if (JSON.stringify(backfilled) !== JSON.stringify(["960001"]))
      fail(`the migration marked gone ${JSON.stringify(backfilled)}, not ["960001"]`);

    await db.query(`delete from public.callsling_recordings`);
    const queue = (...ids: string[]) =>
      Promise.all(
        ids.map((id) =>
          db.query(
            `insert into public.callsling_recordings (call_id, recording_url)
             values ($1, 'https://callsling.com/recording-' || $1)`,
            [id],
          ),
        ),
      );
    const tryOnce = async (
      id: string,
      outcome: "kept" | { error: string; first404?: string; gone?: boolean },
    ) => {
      await db.query(
        `update public.callsling_recordings
           set claimed_until = now() + interval '5 minutes', attempts = attempts + 1,
               last_tried_at = clock_timestamp()
         where call_id = $1`,
        [id],
      );
      if (outcome === "kept")
        await db.query(
          `update public.callsling_recordings
             set stored_at = now(), bytes = 1, content_type = 'audio/x-wav', last_error = null,
                 first_404_at = null, claimed_until = null
           where call_id = $1`,
          [id],
        );
      else
        await db.query(
          `update public.callsling_recordings
             set last_error = $2, first_404_at = $3, gone_at = $4, claimed_until = null
           where call_id = $1`,
          [
            id,
            outcome.error,
            outcome.first404 ?? null,
            outcome.gone === true ? new Date().toISOString() : null,
          ],
        );
    };
    const broken = { error: "Couldn't keep it in the app's storage: full" };
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const notFound = (first404 = hoursAgo(0), gone = false) => ({
      error: "CallSling's audio file answered HTTP 404.",
      first404,
      gone,
    });

    await queue("970001", "970002", "970003");
    for (const id of ["970001", "970002", "970003"]) await tryOnce(id, "kept");
    await expectRecordings("ok", "3 kept, 0 waiting, 0 gone at CallSling.", "with every copy kept");

    await queue("970004", "970005", "970006");
    await tryOnce("970004", broken);
    await tryOnce("970005", broken);
    await expectRecordings("ok", "3 waiting", "after 2 failed tries");
    await tryOnce("970006", broken);
    await expectRecordings(
      "failed",
      "The last 3 tries failed: Couldn't keep it",
      "after 3 failed tries",
    );
    await queue("970007");
    await tryOnce("970007", "kept");
    await expectRecordings("ok", "3 waiting", "after a kept copy");

    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970010", "970011", "970012");
    await tryOnce("970010", "kept");
    await tryOnce("970011", broken);
    await tryOnce("970011", broken);
    await expectRecordings("ok", "2 waiting", "after one recording failed twice");
    await tryOnce("970012", broken);
    await expectRecordings(
      "failed",
      "The last 3 tries failed",
      "after one recording failed twice and another once",
    );

    await queue("970013", "970014", "970015");
    await tryOnce("970013", "kept");
    await tryOnce("970011", broken);
    await expectRecordings(
      "failed",
      "1 has failed its last 3 tries: Couldn't keep it",
      "with a recording failed 3 times between kept ones",
    );
    await tryOnce("970014", "kept");
    await expectRecordings(
      "failed",
      "1 has failed its last 3 tries",
      "while that recording keeps failing",
    );
    await tryOnce("970011", "kept");
    await tryOnce("970012", "kept");
    await expectRecordings("ok", "1 waiting", "once both are kept");

    await queue("970020", "970021", "970022", "970023");
    await tryOnce("970020", notFound());
    await tryOnce("970021", notFound());
    await expectRecordings("warn", "2 answered 404", "with only 404s in their day of grace");
    await tryOnce("970015", broken);
    await expectRecordings("ok", "5 waiting", "with a failure beside 404s in their day of grace");
    await tryOnce("970022", broken);
    await tryOnce("970023", notFound(hoursAgo(30), true));
    await expectRecordings("ok", "1 gone at CallSling", "with a gone recording");
    await tryOnce("970015", broken);
    await expectRecordings(
      "failed",
      "The last 3 tries failed",
      "after 3 failed tries with 404s in grace between",
    );

    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970030", "970031", "970032", "970033");
    await tryOnce("970030", "kept");
    await tryOnce("970031", notFound(hoursAgo(30)));
    await expectRecordings("ok", "3 waiting", "with a 404 past its day after a kept copy");
    await tryOnce("970032", notFound(hoursAgo(30)));
    await tryOnce("970033", notFound(hoursAgo(30)));
    await expectRecordings(
      "failed",
      "The last 3 tries failed: CallSling's audio file answered HTTP 404.",
      "after 3 tries with 404s past their day",
    );

    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970040");
    for (let i = 0; i < 3; i++) await tryOnce("970040", broken);
    await expectRecordings("failed", "The last 3 tries failed", "after 3 failed tries");
    await tryOnce("970040", notFound(hoursAgo(30), true));
    await expectRecordings("ok", "0 kept, 0 waiting, 1 gone at CallSling.", "once it is gone");
    await queue("970041", "970042");
    await tryOnce("970041", broken);
    await tryOnce("970041", broken);
    await tryOnce("970042", broken);
    await expectRecordings("failed", "The last 3 tries failed", "with others failing after it");

    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970050", "970051", "970052", "970053");
    await tryOnce("970051", "kept");
    await tryOnce("970052", "kept");
    await tryOnce("970050", notFound());
    await tryOnce("970050", notFound());
    await tryOnce("970050", broken);
    await expectRecordings("ok", "2 waiting", "after two 404s in grace and one failure");
    await tryOnce("970053", "kept");
    await tryOnce("970050", broken);
    await tryOnce("970050", broken);
    await expectRecordings(
      "failed",
      "1 has failed its last 3 tries",
      "after 3 failures outside the day of grace",
    );

    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970009");
    await tryOnce("970009", notFound(hoursAgo(30), true));
    await db.query(
      `update public.callsling_recordings set last_tried_at = null, claimed_until = null
       where call_id = '970009'`,
    );
    const handed = await select(
      callId.passthrough(),
      `select * from public.claim_callsling_recording(300)`,
    );
    if (handed.some((r) => r.call_id === "970009")) fail("a gone recording was handed out again");
    const handedToCheck = await select(
      callId,
      `select * from public.claim_callsling_recording(300, true)`,
    );
    if (handedToCheck.some((r) => r.call_id === "970009"))
      fail(`a gone recording was handed to "Check now"`);
  } catch (error) {
    fail(`gone recordings or Health's recordings row failed: ${messageOf(error)}`);
  }

  try {
    await db.query(`insert into public.clients (id, name)
      values ('00000000-0000-0000-0000-000000000122', 'Server read check')`);
    await db.query(`insert into public.client_contacts (client_id, kind, value, status, origin, origin_date)
      values ('00000000-0000-0000-0000-000000000122', 'facade_email', 'info@cow.example',
          'confirmed', 'server read', '2026-10-29'),
        ('00000000-0000-0000-0000-000000000122', 'facade_email', 'lsa@cow.example',
          'confirmed', 'server read', '2026-10-29')`);
  } catch (error) {
    fail(`public.client_contacts refused a server-read contact: ${messageOf(error)}`);
  }
  try {
    await db.query(`insert into public.client_contacts (client_id, kind, value, status, origin, origin_date)
      values ('00000000-0000-0000-0000-000000000122', 'facade_email', 'sales@cow.example',
        'unconfirmed', 'server read', '2026-10-29')`);
    fail("public.client_contacts took an unconfirmed server-read contact");
  } catch {
    // refused, as it should be
  }

  try {
    const seeded = await select(
      recipientRow,
      `select name, how, address, channels, switched_on from public.recipients
       where client_id is null`,
    );
    const got = JSON.stringify(seeded);
    const want = JSON.stringify([
      {
        name: "Michael",
        how: "email",
        address: "michael@agency.example",
        channels: ["call", "text", "email", "form", "chat"],
        switched_on: true,
      },
    ]);
    if (got !== want) fail(`the Global recipients started as ${got}, not ${want}`);
    const logged = await select(
      entry.omit({ before: true }),
      `select change, field, after, changed_by from public.config_changes
       where client_id is null and table_name = 'recipients'`,
    );
    const gotLog = JSON.stringify(logged);
    const wantLog = JSON.stringify([
      {
        change: "added",
        field: "recipient",
        after: "Michael · email michael@agency.example · call, text, email, form, chat · on",
        changed_by: null,
      },
    ]);
    if (gotLog !== wantLog) fail(`Michael's seed was logged as ${gotLog}, not ${wantLog}`);
    await db.query(`delete from public.global_settings`);
  } catch (error) {
    fail(`the Global recipients' seed failed: ${messageOf(error)}`);
  }

  const globalRow = (id: string) =>
    `insert into public.global_settings (id, origin, origin_date)
     values (${id}, 'server read', '2026-10-29')`;
  try {
    await db.query(globalRow("default"));
  } catch (error) {
    fail(`public.global_settings refused its first row: ${messageOf(error)}`);
  }
  for (const id of ["default", "false"]) {
    try {
      await db.query(globalRow(id));
      fail(`public.global_settings took a second row (id ${id})`);
    } catch {
      // refused, as it should be
    }
  }

  const client = "00000000-0000-0000-0000-000000000122";
  const history = async () =>
    (
      await select(
        entry,
        `select change, field, before, after, changed_by from public.config_changes
         where client_id = $1 and table_name = 'client_contacts' order by id`,
        [client],
      )
    ).map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | "));
  await db.exec(`
    insert into auth.users (id, email) values ('${STAFF_USER}', 'stefan@example.com');
    insert into public.staff (user_id, email) values ('${STAFF_USER}', 'stefan@example.com');`);
  const signedInAs = async (
    claims: { sub: string; email: string },
    sql: string,
    params?: unknown[],
  ) => {
    await db.exec(`set role authenticated;
      select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try {
      return await db.query(sql, params);
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
    }
  };
  const signedIn = (sql: string, params?: unknown[]) =>
    signedInAs({ sub: STAFF_USER, email: "stefan@example.com" }, sql, params);
  const refusedFromBrowser = async (sql: string, what: string) => {
    try {
      const { affectedRows } = await signedIn(sql);
      if ((affectedRows ?? 0) > 0) fail(`a signed-in user could ${what}`);
    } catch {
      // refused, as it should be
    }
  };
  try {
    const read = JSON.stringify(await history());
    const wantRead = JSON.stringify(["server read |  |  | 2026-10-29 | "]);
    if (read !== wantRead) fail(`the server read started the History as ${read}, not ${wantRead}`);

    const added = await signedIn(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'owner@cow.example') returning id`,
      [client],
    );
    const { id } = firstOf(newId, added);
    await signedIn(`update public.client_contacts set value = 'boss@cow.example' where id = $1`, [
      id,
    ]);
    await signedIn(`delete from public.client_contacts where id = $1`, [id]);
    await signedIn(
      `insert into public.client_contacts (client_id, kind, value) values ($1, 'own_phone', '(214) 555-0100')`,
      [client],
    );
    const got = JSON.stringify(await history());
    const want = JSON.stringify([
      "server read |  |  | 2026-10-29 | ",
      "added | own_email |  | owner@cow.example | stefan@example.com",
      "changed | own_email | owner@cow.example | boss@cow.example | stefan@example.com",
      "removed | own_email | boss@cow.example |  | stefan@example.com",
      "added | own_phone |  | (214) 555-0100 | stefan@example.com",
    ]);
    if (got !== want) fail(`the History of Own email and Own phone is ${got}, not ${want}`);

    await signedIn(`update public.clients set name = 'Server read check, renamed' where id = $1`, [
      client,
    ]);
    const renamed = await select(
      entry.pick({ before: true, after: true, changed_by: true }),
      `select before, after, changed_by from public.config_changes
       where client_id = $1 and table_name = 'clients' and change = 'changed' and field = 'name'`,
      [client],
    );
    if (
      renamed.length !== 1 ||
      renamed[0]?.after !== "Server read check, renamed" ||
      renamed[0].changed_by !== "stefan@example.com"
    )
      fail(`renaming a Client was logged as ${JSON.stringify(renamed)}`);
  } catch (error) {
    fail(`changing an Own email or Own phone failed: ${messageOf(error)}`);
  }

  try {
    const since = await newestEntry();
    await db.query(
      `update public.client_contacts set forwards_to = '{boss@cow.example}'
       where client_id = $1 and value = 'lsa@cow.example'`,
      [client],
    );
    await db.query(
      `delete from public.client_contacts where client_id = $1 and value = 'info@cow.example'`,
      [client],
    );
    const logged = await select(
      entry,
      `select change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | ")),
    );
    const want = JSON.stringify([
      "changed | forwards_to | lsa@cow.example → nowhere | lsa@cow.example → boss@cow.example | ",
      "removed | facade_email | info@cow.example |  | ",
    ]);
    if (got !== want) fail(`changing the server read's rows was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`changing the server read's rows failed: ${messageOf(error)}`);
  }

  try {
    const other = "00000000-0000-0000-0000-000000000108";
    await db.query(`insert into public.clients (id, name) values ($1, 'Move check')`, [other]);
    const since = await newestEntry();
    await db.query(
      `update public.client_contacts set client_id = $2 where client_id = $1 and value = 'lsa@cow.example'`,
      [client, other],
    );
    await db.query(
      `update public.client_contacts set kind = 'own_email', value = 'office@cow.example'
       where client_id = $1 and kind = 'own_phone'`,
      [client],
    );
    await db.query(
      `update public.client_contacts set status = 'unconfirmed'
       where client_id = $1 and value = 'office@cow.example'`,
      [client],
    );
    await db.query(
      `update public.client_contacts set kind = 'own_phone', value = '(214) 555-0199',
         status = 'confirmed'
       where client_id = $1 and value = 'office@cow.example'`,
      [client],
    );
    const logged = await select(
      clientEntry,
      `select client_id, change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.map((e) =>
        [
          e.client_id === client ? "this" : e.client_id === other ? "other" : e.client_id,
          e.change,
          e.field,
          e.before,
          e.after,
          e.changed_by,
        ].join(" | "),
      ),
    );
    const want = JSON.stringify([
      "this | changed | forwards_to | lsa@cow.example → boss@cow.example | lsa@cow.example → nowhere | ",
      "this | removed | facade_email | lsa@cow.example |  | ",
      "other | added | facade_email |  | lsa@cow.example | ",
      "other | changed | forwards_to | lsa@cow.example → nowhere | lsa@cow.example → boss@cow.example | ",
      "this | removed | own_phone | (214) 555-0100 |  | ",
      "this | added | own_email |  | office@cow.example | ",
      "this | changed | status | office@cow.example (confirmed) | office@cow.example (unconfirmed) | ",
      "this | removed | own_email | office@cow.example |  | ",
      "this | added | own_phone |  | (214) 555-0199 | ",
      "this | changed | status | office@cow.example (unconfirmed) | (214) 555-0199 (confirmed) | ",
    ]);
    if (got !== want)
      fail(`moving a contact or changing its status was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`moving a contact or changing its status failed: ${messageOf(error)}`);
  }

  try {
    const { client_id: drainiacz } = await selectFirst(
      z.object({ client_id: maybeText }),
      `select client_id from public.callsling_companies where company_id = '43639'`,
    );
    await signedIn(
      `update public.callsling_companies set client_id = $1 where company_id = '43639'`,
      [client],
    );
    const links = await select(
      clientEntry.omit({ field: true }),
      `select client_id, change, before, after, changed_by from public.config_changes
       where table_name = 'callsling_companies' and row_id = '43639' order by id`,
    );
    const got = JSON.stringify(
      links.map((e) =>
        [
          e.client_id === client ? "new" : e.client_id === drainiacz ? "old" : e.client_id,
          e.change,
          e.before,
          e.after,
          e.changed_by,
        ].join(" | "),
      ),
    );
    const want = JSON.stringify([
      "old | removed | Drainiacz (Company 43639) |  | stefan@example.com",
      "new | added |  | Drainiacz (Company 43639) | stefan@example.com",
    ]);
    if (got !== want) fail(`moving a CallSling company was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`moving a CallSling company failed: ${messageOf(error)}`);
  }

  const facadeEmailColumn = await select(
    z.object({}),
    `select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'clients' and column_name = 'facade_email'`,
  );
  if (facadeEmailColumn.length > 0) fail("public.clients still has the unused facade_email column");

  await refusedFromBrowser(
    `insert into public.client_contacts (client_id, kind, value)
     values ('${client}', 'facade_email', 'new@cow.example')`,
    "add a Facade email",
  );
  await refusedFromBrowser(
    `update public.client_contacts set value = 'x@cow.example' where kind = 'facade_email'`,
    "change a Facade email",
  );
  await refusedFromBrowser(
    `delete from public.client_contacts where kind = 'facade_email'`,
    "remove a Facade email",
  );
  await refusedFromBrowser(
    `insert into public.client_contacts (client_id, kind, value, origin, origin_date)
     values ('${client}', 'own_email', 'a@cow.example', 'server read', '2026-10-29')`,
    "add an Own email as read from our servers",
  );
  await refusedFromBrowser(
    `update public.client_contacts set kind = 'own_email' where kind = 'own_phone'`,
    "turn an Own phone into an Own email",
  );
  await refusedFromBrowser(
    `insert into public.config_changes (client_id, table_name, change)
     values ('${client}', 'clients', 'changed')`,
    "write a History entry",
  );

  try {
    const since = await newestEntry();
    await db.query(
      `insert into public.client_contacts
        (client_id, kind, value, forwards_to, status, origin, origin_date)
      values ($1, 'facade_email', 'jobs@cow.example', '{owner@cow.example}', 'confirmed',
          'server read', '2026-10-29'),
        ($1, 'facade_email', 'sales@cow.example', '{}', 'confirmed', 'server read', '2026-10-29')`,
      [client],
    );
    const logged = await select(
      entry,
      `select change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | ")),
    );
    const want = JSON.stringify([
      "server read |  |  | 2026-10-29 | ",
      "added | facade_email |  | jobs@cow.example | ",
      "changed | forwards_to | jobs@cow.example → nowhere | jobs@cow.example → owner@cow.example | ",
      "added | facade_email |  | sales@cow.example | ",
    ]);
    if (got !== want) fail(`a later server read was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`a server read's History entry failed: ${messageOf(error)}`);
  }

  const A = "00000000-0000-0000-0000-00000000a108";
  const B = "00000000-0000-0000-0000-00000000b108";
  const K = "00000000-0000-0000-0000-00000000c108";
  const L = "00000000-0000-0000-0000-00000000d108";
  const M = "00000000-0000-0000-0000-00000000e109";
  const named: Record<string, string> = { [A]: "A", [B]: "B", [K]: "K", [L]: "L", [M]: "M" };
  const contact = (
    value: string,
    { kind = "facade_email", forwards = "{}", status = "confirmed" } = {},
  ) =>
    `insert into public.client_contacts (client_id, kind, value, forwards_to, status)
     values ('${A}', '${kind}', '${value}', '${forwards}', '${status}')`;
  const company = (id: string, clientId: string | null) =>
    `insert into public.callsling_companies (company_id, company_name, client_id)
     values ('${id}', 'H${id}', ${clientId === null ? "null" : `'${clientId}'`})`;
  const facade = (id: string, clientId: string | null) => [
    company(`c${id}`, clientId),
    `insert into public.callsling_numbers (tracking_number_id, phone_number, company_id)
     values ('${id}', '+1555${id}', 'c${id}')`,
  ];
  const relinked = (id: string, clientId: string | null) =>
    `update public.callsling_companies set client_id = ${clientId === null ? "null" : `'${clientId}'`}
     where company_id = 'c${id}'`;
  const ringTo = (id: string, ring: string | null) =>
    `insert into public.facade_phone_ring_tos (tracking_number_id, ring_to)
     values ('${id}', ${ring === null ? "null" : `'${ring}'`})`;
  const writes: [what: string, setup: string[], write: string, want: string[]][] = [
    [
      "a Facade email added with its forwarding, unconfirmed",
      [],
      contact("c1@a.example", { forwards: "{o@a.example}", status: "unconfirmed" }),
      [
        "A | added | facade_email |  | c1@a.example",
        "A | changed | forwards_to | c1@a.example → nowhere | c1@a.example → o@a.example",
        "A | changed | status |  | c1@a.example (unconfirmed)",
      ],
    ],
    [
      "an Own phone added",
      [],
      contact("(214) 555-0102", { kind: "own_phone" }),
      ["A | added | own_phone |  | (214) 555-0102"],
    ],
    [
      "a contact's value changed",
      [contact("c3@a.example", { kind: "own_email" })],
      `update public.client_contacts set value = 'c3b@a.example' where value = 'c3@a.example'`,
      ["A | changed | own_email | c3@a.example | c3b@a.example"],
    ],
    [
      "a Facade email's forwarding changed",
      [contact("c4@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set forwards_to = '{b@a.example}' where value = 'c4@a.example'`,
      ["A | changed | forwards_to | c4@a.example → a@a.example | c4@a.example → b@a.example"],
    ],
    [
      "a Facade email's forwarding cleared",
      [contact("c5@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set forwards_to = '{}' where value = 'c5@a.example'`,
      ["A | changed | forwards_to | c5@a.example → a@a.example | c5@a.example → nowhere"],
    ],
    [
      "a contact's status changed",
      [contact("c6@a.example", { kind: "own_email" })],
      `update public.client_contacts set status = 'unconfirmed' where value = 'c6@a.example'`,
      ["A | changed | status | c6@a.example (confirmed) | c6@a.example (unconfirmed)"],
    ],
    [
      "a Facade email's value, forwarding and status changed at once",
      [contact("c7@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts
       set value = 'c7b@a.example', forwards_to = '{b@a.example}', status = 'unconfirmed'
       where value = 'c7@a.example'`,
      [
        "A | changed | facade_email | c7@a.example | c7b@a.example",
        "A | changed | forwards_to | c7@a.example → a@a.example | c7b@a.example → b@a.example",
        "A | changed | status | c7@a.example (confirmed) | c7b@a.example (unconfirmed)",
      ],
    ],
    [
      "a Facade email turned into an Own email, its forwarding cleared",
      [contact("c8@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set kind = 'own_email', forwards_to = '{}'
       where value = 'c8@a.example'`,
      [
        "A | removed | facade_email | c8@a.example | ",
        "A | added | own_email |  | c8@a.example",
        "A | changed | forwards_to | c8@a.example → a@a.example | c8@a.example → nowhere",
      ],
    ],
    [
      "an Own email turned into a Facade email that forwards",
      [contact("c9@a.example", { kind: "own_email" })],
      `update public.client_contacts set kind = 'facade_email', forwards_to = '{b@a.example}'
       where value = 'c9@a.example'`,
      [
        "A | removed | own_email | c9@a.example | ",
        "A | added | facade_email |  | c9@a.example",
        "A | changed | forwards_to | c9@a.example → nowhere | c9@a.example → b@a.example",
      ],
    ],
    [
      "a Facade email moved to another Client",
      [contact("c10@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set client_id = '${B}' where value = 'c10@a.example'`,
      [
        "A | changed | forwards_to | c10@a.example → a@a.example | c10@a.example → nowhere",
        "A | removed | facade_email | c10@a.example | ",
        "B | added | facade_email |  | c10@a.example",
        "B | changed | forwards_to | c10@a.example → nowhere | c10@a.example → a@a.example",
      ],
    ],
    [
      "a Facade email moved to another Client, its forwarding cleared",
      [contact("c11@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set client_id = '${B}', forwards_to = '{}'
       where value = 'c11@a.example'`,
      [
        "A | changed | forwards_to | c11@a.example → a@a.example | c11@a.example → nowhere",
        "A | removed | facade_email | c11@a.example | ",
        "B | added | facade_email |  | c11@a.example",
      ],
    ],
    [
      "a Facade email moved to another Client, its forwarding changed",
      [contact("c12@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set client_id = '${B}', forwards_to = '{b@a.example}'
       where value = 'c12@a.example'`,
      [
        "A | changed | forwards_to | c12@a.example → a@a.example | c12@a.example → nowhere",
        "A | removed | facade_email | c12@a.example | ",
        "B | added | facade_email |  | c12@a.example",
        "B | changed | forwards_to | c12@a.example → nowhere | c12@a.example → b@a.example",
      ],
    ],
    [
      "an unconfirmed contact moved to another Client",
      [contact("c13@a.example", { kind: "own_email", status: "unconfirmed" })],
      `update public.client_contacts set client_id = '${B}' where value = 'c13@a.example'`,
      [
        "A | removed | own_email | c13@a.example | ",
        "B | added | own_email |  | c13@a.example",
        "B | changed | status |  | c13@a.example (unconfirmed)",
        "B | added | recipient |  | the Client · email c13@a.example · form · on",
      ],
    ],
    [
      "a contact moved to another Client and confirmed",
      [contact("c14@a.example", { kind: "own_email", status: "unconfirmed" })],
      `update public.client_contacts set client_id = '${B}', status = 'confirmed'
       where value = 'c14@a.example'`,
      ["A | removed | own_email | c14@a.example | ", "B | added | own_email |  | c14@a.example"],
    ],
    [
      "a Facade email moved to another Client and kind, its value, forwarding and status changed",
      [contact("c15@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set client_id = '${B}', kind = 'own_phone',
         value = '(214) 555-0115', forwards_to = '{}', status = 'unconfirmed'
       where value = 'c15@a.example'`,
      [
        "A | changed | forwards_to | c15@a.example → a@a.example | c15@a.example → nowhere",
        "A | removed | facade_email | c15@a.example | ",
        "B | added | own_phone |  | (214) 555-0115",
        "B | changed | status |  | (214) 555-0115 (unconfirmed)",
      ],
    ],
    [
      "a contact given a new id",
      [contact("c16@a.example", { kind: "own_email" })],
      `update public.client_contacts set id = gen_random_uuid() where value = 'c16@a.example'`,
      ["A | removed | own_email | c16@a.example | ", "A | added | own_email |  | c16@a.example"],
    ],
    [
      "where a contact came from changed",
      [contact("c17@a.example", { kind: "own_email" })],
      `update public.client_contacts
       set origin = 'server read', origin_date = '2026-10-01', created_at = now() - interval '1 day'
       where value = 'c17@a.example'`,
      [],
    ],
    [
      "a contact written again as it was",
      [contact("c18@a.example", { forwards: "{a@a.example}" })],
      `update public.client_contacts set value = value, forwards_to = forwards_to, status = status
       where value = 'c18@a.example'`,
      [],
    ],
    [
      "an Own email removed",
      [contact("c19@a.example", { kind: "own_email", status: "unconfirmed" })],
      `delete from public.client_contacts where value = 'c19@a.example'`,
      ["A | removed | own_email | c19@a.example | "],
    ],
    [
      "a Facade email that forwards removed",
      [contact("c20@a.example", { forwards: "{a@a.example}" })],
      `delete from public.client_contacts where value = 'c20@a.example'`,
      [
        "A | changed | forwards_to | c20@a.example → a@a.example | c20@a.example → nowhere",
        "A | removed | facade_email | c20@a.example | ",
      ],
    ],
    [
      "a Client added",
      [],
      `insert into public.clients (id, name) values ('${K}', 'History K')`,
      ["K | added | name |  | History K"],
    ],
    [
      "a Client added with a flag",
      [],
      `insert into public.clients (id, name, flag) values ('${L}', 'History L', 'Which number?')`,
      ["L | added | name |  | History L", "L | changed | flag |  | Which number?"],
    ],
    [
      "a Client's flag set",
      [],
      `update public.clients set flag = 'Q1' where id = '${A}'`,
      ["A | changed | flag |  | Q1"],
    ],
    [
      "a Client renamed and its flag changed at once",
      [`update public.clients set flag = 'Q1' where id = '${A}'`],
      `update public.clients set name = 'History A, renamed', flag = 'Q2' where id = '${A}'`,
      ["A | changed | name | History A | History A, renamed", "A | changed | flag | Q1 | Q2"],
    ],
    [
      "a Client's flag cleared",
      [`update public.clients set flag = 'Q2' where id = '${A}'`],
      `update public.clients set flag = null where id = '${A}'`,
      ["A | changed | flag | Q2 | "],
    ],
    [
      "a Client added inactive, with its business details",
      [],
      `insert into public.clients (id, name, active, trade, service_area, owner_name)
       values ('${M}', 'History M', false, 'Roofing', 'Dallas', 'Pat')`,
      [
        "M | added | name |  | History M",
        "M | changed | active |  | inactive",
        "M | changed | trade |  | Roofing",
        "M | changed | service_area |  | Dallas",
        "M | changed | owner_name |  | Pat",
      ],
    ],
    [
      "a Client marked inactive",
      [],
      `update public.clients set active = false where id = '${A}'`,
      ["A | changed | active | active | inactive"],
    ],
    [
      "a Client marked active again",
      [`update public.clients set active = false where id = '${A}'`],
      `update public.clients set active = true where id = '${A}'`,
      ["A | changed | active | inactive | active"],
    ],
    [
      "a Client's business details set",
      [],
      `update public.clients set trade = 'Roofing', service_area = 'Dallas', owner_name = 'Pat'
       where id = '${A}'`,
      [
        "A | changed | trade |  | Roofing",
        "A | changed | service_area |  | Dallas",
        "A | changed | owner_name |  | Pat",
      ],
    ],
    [
      "a Client's business details changed and cleared, and it marked inactive, at once",
      [
        `update public.clients set active = true, trade = 'Roofing', service_area = 'Dallas',
         owner_name = 'Pat' where id = '${A}'`,
      ],
      `update public.clients set active = false, trade = 'Plumbing', service_area = null,
       owner_name = 'Sam' where id = '${A}'`,
      [
        "A | changed | active | active | inactive",
        "A | changed | trade | Roofing | Plumbing",
        "A | changed | service_area | Dallas | ",
        "A | changed | owner_name | Pat | Sam",
      ],
    ],
    [
      "a Client's business details written again as they were",
      [],
      `update public.clients set active = active, trade = trade, service_area = service_area,
       owner_name = owner_name where id = '${A}'`,
      [],
    ],
    [
      "when a Client was added changed",
      [],
      `update public.clients set created_at = now() - interval '1 day' where id = '${A}'`,
      [],
    ],
    ["a CallSling company added, linked to none", [], company("910001", null), []],
    [
      "a CallSling company added, linked to a Client",
      [],
      company("910002", A),
      ["A | added | callsling_company |  | H910002 (Company 910002)"],
    ],
    [
      "a CallSling company linked",
      [company("910003", null)],
      `update public.callsling_companies set client_id = '${A}' where company_id = '910003'`,
      ["A | added | callsling_company |  | H910003 (Company 910003)"],
    ],
    [
      "a CallSling company unlinked",
      [company("910004", A)],
      `update public.callsling_companies set client_id = null where company_id = '910004'`,
      ["A | removed | callsling_company | H910004 (Company 910004) | "],
    ],
    [
      "a CallSling company moved to another Client and renamed at once",
      [company("910005", A)],
      `update public.callsling_companies set client_id = '${B}', company_name = 'H910005 renamed'
       where company_id = '910005'`,
      [
        "A | removed | callsling_company | H910005 (Company 910005) | ",
        "B | added | callsling_company |  | H910005 renamed (Company 910005)",
      ],
    ],
    [
      "a linked CallSling company given another company ID",
      [company("910006", A)],
      `update public.callsling_companies set company_id = '910016' where company_id = '910006'`,
      [
        "A | removed | callsling_company | H910006 (Company 910006) | ",
        "A | added | callsling_company |  | H910006 (Company 910016)",
      ],
    ],
    [
      "a linked CallSling company renamed, with its campaign",
      [company("910007", A)],
      `update public.callsling_companies
       set company_name = 'H910007 renamed', campaign_id = '1', campaign_name = 'C'
       where company_id = '910007'`,
      [],
    ],
    [
      "a linked CallSling company removed",
      [company("910008", A)],
      `delete from public.callsling_companies where company_id = '910008'`,
      ["A | removed | callsling_company | H910008 (Company 910008) | "],
    ],
    [
      "a CallSling company linked to none removed",
      [company("910009", null)],
      `delete from public.callsling_companies where company_id = '910009'`,
      [],
    ],
    [
      "a ring-to number set for a Facade phone",
      facade("920001", A),
      ringTo("920001", "(214) 555-0101"),
      ["A | changed | ring_to | +1555920001 → not set | +1555920001 → (214) 555-0101"],
    ],
    [
      "a Facade phone's row added with no ring-to number",
      facade("920002", A),
      ringTo("920002", null),
      [],
    ],
    [
      "a ring-to number changed",
      [...facade("920003", A), ringTo("920003", "(214) 555-0101")],
      `update public.facade_phone_ring_tos set ring_to = '(214) 555-0102'
       where tracking_number_id = '920003'`,
      ["A | changed | ring_to | +1555920003 → (214) 555-0101 | +1555920003 → (214) 555-0102"],
    ],
    [
      "a ring-to number cleared",
      [...facade("920004", A), ringTo("920004", "(214) 555-0101")],
      `update public.facade_phone_ring_tos set ring_to = null where tracking_number_id = '920004'`,
      ["A | changed | ring_to | +1555920004 → (214) 555-0101 | +1555920004 → not set"],
    ],
    [
      "a cleared ring-to number set again",
      [...facade("920005", A), ringTo("920005", null)],
      `update public.facade_phone_ring_tos set ring_to = '(214) 555-0101'
       where tracking_number_id = '920005'`,
      ["A | changed | ring_to | +1555920005 → not set | +1555920005 → (214) 555-0101"],
    ],
    [
      "a Facade phone's number changed in the numbers table",
      [...facade("920006", A), ringTo("920006", "(214) 555-0101")],
      `update public.callsling_numbers set phone_number = '+1555920016'
       where tracking_number_id = '920006'`,
      [],
    ],
    [
      "a ring-to number cleared after its number's company was relinked to another Client",
      [...facade("920007", A), ringTo("920007", "(214) 555-0101"), relinked("920007", B)],
      `update public.facade_phone_ring_tos set ring_to = null where tracking_number_id = '920007'`,
      ["B | changed | ring_to | +1555920007 → (214) 555-0101 | +1555920007 → not set"],
    ],
    [
      "a ring-to number changed after its number's company was relinked to another Client",
      [...facade("920008", A), ringTo("920008", "(214) 555-0101"), relinked("920008", B)],
      `update public.facade_phone_ring_tos set ring_to = '(214) 555-0102'
       where tracking_number_id = '920008'`,
      ["B | changed | ring_to | +1555920008 → (214) 555-0101 | +1555920008 → (214) 555-0102"],
    ],
    [
      "a ring-to number changed after its number moved to a company linked to another Client",
      [
        ...facade("920009", A),
        ringTo("920009", "(214) 555-0101"),
        company("c920009b", B),
        `update public.callsling_numbers set company_id = 'c920009b'
         where tracking_number_id = '920009'`,
      ],
      `update public.facade_phone_ring_tos set ring_to = '(214) 555-0102'
       where tracking_number_id = '920009'`,
      ["B | changed | ring_to | +1555920009 → (214) 555-0101 | +1555920009 → (214) 555-0102"],
    ],
    [
      "a ring-to number set for a number whose company is linked to no Client",
      facade("920010", null),
      ringTo("920010", "(214) 555-0101"),
      [],
    ],
    [
      "a ring-to number given another tracking number",
      [...facade("920011", A), ...facade("920021", B), ringTo("920011", "(214) 555-0101")],
      `update public.facade_phone_ring_tos set tracking_number_id = '920021'
       where tracking_number_id = '920011'`,
      [
        "A | changed | ring_to | +1555920011 → (214) 555-0101 | +1555920011 → not set",
        "B | changed | ring_to | +1555920021 → not set | +1555920021 → (214) 555-0101",
      ],
    ],
    [
      "a ring-to number written again as it was, and when it was added changed",
      [...facade("920014", A), ringTo("920014", "(214) 555-0101")],
      `update public.facade_phone_ring_tos
       set ring_to = ring_to, created_at = now() - interval '1 day'
       where tracking_number_id = '920014'`,
      [],
    ],
    [
      "a ring-to number removed",
      [...facade("920015", A), ringTo("920015", "(214) 555-0101")],
      `delete from public.facade_phone_ring_tos where tracking_number_id = '920015'`,
      ["A | changed | ring_to | +1555920015 → (214) 555-0101 | +1555920015 → not set"],
    ],
    [
      "a Facade phone's row with no ring-to number removed",
      [...facade("920016", A), ringTo("920016", null)],
      `delete from public.facade_phone_ring_tos where tracking_number_id = '920016'`,
      [],
    ],
  ];
  try {
    await db.query(
      `insert into public.clients (id, name) values ($1, 'History A'), ($2, 'History B')`,
      [A, B],
    );
  } catch (error) {
    fail(`adding the History check's Clients failed: ${messageOf(error)}`);
  }
  for (const [what, setup, write, want] of writes) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = await newestEntry();
      await db.query(write);
      const rows = await select(
        clientEntry,
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      );
      const got = JSON.stringify(
        rows.map((e) =>
          [
            e.client_id === null ? null : (named[e.client_id] ?? e.client_id),
            e.change,
            e.field,
            e.before,
            e.after,
          ].join(" | "),
        ),
      );
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${messageOf(error)}`);
    }
  }
  try {
    const seededClients = await selectFirst(
      count,
      `select count(*)::int as n from public.clients
       where name = 'SVI Insurance Group' and active and trade is null and service_area is null
         and owner_name is null`,
    );
    if (seededClients.n !== 1) fail("a seeded Client didn't start active with no business details");
  } catch (error) {
    fail(`reading a seeded Client's business details failed: ${messageOf(error)}`);
  }
  for (const column of ["trade", "service_area", "owner_name"]) {
    try {
      await db.query(
        `update public.clients set ${column} = '  ' where name = 'SVI Insurance Group'`,
      );
      fail(`a blank ${column} wasn't refused`);
    } catch {
      // refused, as it should be
    }
  }
  for (const [what, write] of [
    ["a Client removed", `delete from public.clients where name = 'SVI Insurance Group'`],
    [
      "a Client given a new id",
      `update public.clients set id = gen_random_uuid() where name = 'SVI Insurance Group'`,
    ],
    ["the Clients truncated", "truncate public.clients"],
    ["the contacts truncated", "truncate public.client_contacts"],
    ["the CallSling companies truncated", "truncate public.callsling_companies"],
    ["the ring-to numbers truncated", "truncate public.facade_phone_ring_tos"],
  ] satisfies [what: string, write: string][]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused, and goes unlogged`);
    } catch {
      // refused, as it should be
    }
  }

  try {
    for (const sql of facade("930001", A)) await db.query(sql);
    const set = (id: string, ring: string | null) =>
      signedIn(
        `insert into public.facade_phone_ring_tos (tracking_number_id, ring_to)
         values ($1, $2)
         on conflict (tracking_number_id) do update set
           tracking_number_id = excluded.tracking_number_id, ring_to = excluded.ring_to`,
        [id, ring],
      );
    const since = await newestEntry();
    await set("930001", "(214) 555-0101");
    await set("930001", "(214) 555-0102");
    await set("930001", null);
    await db.query(relinked("930001", B));
    await set("930001", "(214) 555-0103");
    const rows = await select(
      clientEntry.omit({ change: true, field: true }),
      `select client_id, before, after, changed_by from public.config_changes
       where id > $1 and table_name = 'facade_phone_ring_tos' order by id`,
      [since],
    );
    const got = JSON.stringify(
      rows.map((e) =>
        [
          e.client_id === null ? undefined : named[e.client_id],
          e.before,
          e.after,
          e.changed_by,
        ].join(" | "),
      ),
    );
    const want = JSON.stringify([
      "A | +1555930001 → not set | +1555930001 → (214) 555-0101 | stefan@example.com",
      "A | +1555930001 → (214) 555-0101 | +1555930001 → (214) 555-0102 | stefan@example.com",
      "A | +1555930001 → (214) 555-0102 | +1555930001 → not set | stefan@example.com",
      "B | +1555930001 → not set | +1555930001 → (214) 555-0103 | stefan@example.com",
    ]);
    if (got !== want) fail(`the browser's ring-to writes were logged as ${got}, not ${want}`);

    for (const sql of facade("930002", A)) await db.query(sql);
    for (const sql of facade("930003", null)) await db.query(sql);
    const read = JSON.stringify(
      rowsOf(
        z.object({
          tracking_number_id: maybeText,
          client_id: maybeText,
          phone_number: maybeText,
          ring_to: maybeText,
        }),
        await signedIn(
          `select tracking_number_id, client_id, phone_number, ring_to
           from public.facade_phone_ring_tos_by_client
           where tracking_number_id in ('930001', '930002', '930003') order by tracking_number_id`,
        ),
      ).map((r) => [
        r.tracking_number_id,
        r.client_id === null ? undefined : named[r.client_id],
        r.phone_number,
        r.ring_to,
      ]),
    );
    const wantRead = JSON.stringify([
      ["930001", "B", "+1555930001", "(214) 555-0103"],
      ["930002", "A", "+1555930002", null],
    ]);
    if (read !== wantRead)
      fail(`the browser read the ring-to numbers by Client as ${read}, not ${wantRead}`);

    await refusedFromBrowser(
      `delete from public.facade_phone_ring_tos where tracking_number_id = '930001'`,
      "remove a ring-to number's row",
    );
    await refusedFromBrowser(
      `update public.facade_phone_ring_tos set created_at = now()`,
      "change when a ring-to number's row was added",
    );
    await refusedFromBrowser(
      `update public.facade_phone_ring_tos_by_client set ring_to = null`,
      "write to the ring-to numbers by Client, which is only read",
    );
  } catch (error) {
    fail(`setting a ring-to number in the app failed: ${messageOf(error)}`);
  }

  try {
    await signedIn(
      `insert into public.facade_phone_ring_tos (tracking_number_id, ring_to)
       values ('930009', '(214) 555-0101')`,
    );
    fail("a ring-to number was kept for a tracking number the numbers table doesn't have");
  } catch {
    // refused, as it should be
  }

  try {
    const expectRingTo = async (status: string, text: string, when: string) => {
      await db.query(`select public.check_callsling_health()`);
      const found = (
        await select(
          healthRow,
          `select status, message from public.health where system = 'callsling' and key = 'ring-to'`,
        )
      )[0];
      if (found?.status !== status || found.message?.includes(text) !== true)
        fail(
          `Health's ring-to row ${when} is ${JSON.stringify(found)}, not ${status} with "${text}"`,
        );
    };
    const typed = async (id: string, ring: string | null, clientId = A) => {
      for (const sql of facade(id, clientId)) await db.query(sql);
      await db.query(ringTo(id, ring));
    };
    await db.query(`delete from public.facade_phone_ring_tos`);
    await typed("940001", null);
    await expectRingTo("ok", "No ring-to number is set yet.", "with none set");

    await db.query(
      `insert into public.client_contacts (client_id, kind, value)
       values ('${A}', 'own_phone', '(214) 555-0141'), ('${A}', 'own_phone', '214.555.0142')`,
    );
    await typed("940002", "+1 214 555 0142");
    await typed("940003", "2145550141");
    await expectRingTo(
      "ok",
      "2 set, each matching an Own phone of its Client.",
      "with each matching, however written",
    );

    await typed("940004", "(214) 555-0199");
    await expectRingTo(
      "failed",
      "1 of 3 set differs: History A, renamed's +1555940004 rings (214) 555-0199, not an Own phone.",
      "with one differing",
    );
    await typed("940005", "(214) 555-0141", K);
    await expectRingTo(
      "failed",
      "History K's +1555940005 rings (214) 555-0141, and History K has no Own phone yet.",
      "with one whose Client has no Own phone",
    );
    await expectRingTo("failed", "2 of 4 set differ: ", "with two differing");

    await db.query(`delete from public.facade_phone_ring_tos where ring_to is not null`);
    await expectRingTo("ok", "No ring-to number is set yet.", "once each is removed");

    await db.query(
      `insert into public.client_contacts (client_id, kind, value)
       values ('${B}', 'own_phone', '(214) 555-0199')`,
    );
    await typed("940006", "(214) 555-0199");
    await expectRingTo(
      "failed",
      "History A, renamed's +1555940006 rings (214) 555-0199",
      "with one differing from its Client, A",
    );
    await db.query(relinked("940006", B));
    await expectRingTo(
      "ok",
      "1 set, each matching an Own phone of its Client.",
      "once its company is relinked to B, whose Own phone it is",
    );
    await typed("940007", "(214) 555-0141");
    await expectRingTo("ok", "2 set, each matching", "with one matching A's Own phone");
    await db.query(relinked("940007", B));
    await expectRingTo(
      "failed",
      "1 of 2 set differs: History B's +1555940007 rings (214) 555-0141, not an Own phone.",
      "once its company is relinked to B, whose Own phone it isn't",
    );
    await db.query(relinked("940007", null));
    await expectRingTo("ok", "1 set, each matching", "once its company is linked to none");

    await typed("940008", "(214) 555-0141");
    await expectRingTo("ok", "2 set, each matching", "with one matching A's Own phone again");
    await db.query(company("c940008b", B));
    await db.query(
      `update public.callsling_numbers set company_id = 'c940008b' where tracking_number_id = '940008'`,
    );
    await expectRingTo(
      "failed",
      "History B's +1555940008 rings (214) 555-0141, not an Own phone.",
      "once its number moves to a company linked to B",
    );
  } catch (error) {
    fail(`Health's ring-to check failed: ${messageOf(error)}`);
  }

  const domain = (name: string, more: Record<string, string | null> = {}) => {
    const row: Record<string, string | null> = { client_id: A, role: "client_site", ...more };
    const domainColumns = ["name", ...Object.keys(row)];
    const values = [name, ...Object.values(row)].map((v) => (v === null ? "null" : `'${v}'`));
    return `insert into public.client_domains (${domainColumns.join(", ")}) values (${values.join(", ")})`;
  };
  const unknown = "owner: none yet; DNS: none yet; mail: none yet";
  const domainWrites: [what: string, setup: string[], write: string, want: string[]][] = [
    [
      "a domain added",
      [],
      domain("d1.example"),
      [`A | added | domain |  | d1.example (Client site; ${unknown})`],
    ],
    [
      "a domain added with who owns it, controls its DNS and hosts its mail",
      [],
      domain("d2.example", {
        role: "both",
        owner: "client",
        dns_control: "other",
        dns_company: "Cloudflare",
        mail_host: "royal_bully",
      }),
      [
        "A | added | domain |  | d2.example (Client site and Facade domain; owner: the Client; DNS: Cloudflare; mail: Royal Bully)",
      ],
    ],
    [
      "a domain renamed",
      [domain("d3.example")],
      `update public.client_domains set name = 'd3b.example' where name = 'd3.example'`,
      ["A | changed | domain | d3.example | d3b.example"],
    ],
    [
      "a domain's role changed",
      [domain("d4.example")],
      `update public.client_domains set role = 'facade_domain' where name = 'd4.example'`,
      ["A | changed | domain_role | d4.example (Client site) | d4.example (Facade domain)"],
    ],
    [
      "who owns a domain set",
      [domain("d5.example")],
      `update public.client_domains set owner = 'royal_bully' where name = 'd5.example'`,
      ["A | changed | domain_owner | d5.example (none yet) | d5.example (Royal Bully)"],
    ],
    [
      "the other company that controls a domain's DNS renamed",
      [domain("d6.example", { dns_control: "other", dns_company: "GoDaddy" })],
      `update public.client_domains set dns_company = 'Cloudflare' where name = 'd6.example'`,
      ["A | changed | domain_dns | d6.example (GoDaddy) | d6.example (Cloudflare)"],
    ],
    [
      "where a domain's mail is hosted cleared",
      [domain("d7.example", { mail_host: "other", mail_company: "Google Workspace" })],
      `update public.client_domains set mail_host = null, mail_company = null where name = 'd7.example'`,
      ["A | changed | domain_mail | d7.example (Google Workspace) | d7.example (none yet)"],
    ],
    [
      "a domain renamed, its role, owner, DNS and mail host changed at once",
      [domain("d8.example", { owner: "client" })],
      `update public.client_domains set name = 'd8b.example', role = 'both', owner = 'royal_bully',
         dns_control = 'client', mail_host = 'other', mail_company = 'Zoho'
       where name = 'd8.example'`,
      [
        "A | changed | domain | d8.example | d8b.example",
        "A | changed | domain_role | d8.example (Client site) | d8b.example (Client site and Facade domain)",
        "A | changed | domain_owner | d8.example (the Client) | d8b.example (Royal Bully)",
        "A | changed | domain_dns | d8.example (none yet) | d8b.example (the Client)",
        "A | changed | domain_mail | d8.example (none yet) | d8b.example (Zoho)",
      ],
    ],
    [
      "a domain moved to another Client",
      [domain("d9.example", { owner: "client" })],
      `update public.client_domains set client_id = '${B}' where name = 'd9.example'`,
      [
        "A | removed | domain | d9.example (Client site; owner: the Client; DNS: none yet; mail: none yet) | ",
        "B | added | domain |  | d9.example (Client site; owner: the Client; DNS: none yet; mail: none yet)",
      ],
    ],
    [
      "a domain moved to another Client, renamed and its role and owner changed at once",
      [domain("d10.example", { owner: "client" })],
      `update public.client_domains set client_id = '${B}', name = 'd10b.example',
         role = 'facade_domain', owner = null
       where name = 'd10.example'`,
      [
        "A | removed | domain | d10.example (Client site; owner: the Client; DNS: none yet; mail: none yet) | ",
        `B | added | domain |  | d10b.example (Facade domain; ${unknown})`,
      ],
    ],
    [
      "a domain given a new id",
      [domain("d11.example")],
      `update public.client_domains set id = gen_random_uuid() where name = 'd11.example'`,
      [
        `A | removed | domain | d11.example (Client site; ${unknown}) | `,
        `A | added | domain |  | d11.example (Client site; ${unknown})`,
      ],
    ],
    [
      "when a domain was added changed",
      [domain("d12.example")],
      `update public.client_domains set created_at = now() - interval '1 day' where name = 'd12.example'`,
      [],
    ],
    [
      "a domain written again as it was",
      [domain("d13.example", { owner: "other", owner_company: "Wix" })],
      `update public.client_domains set name = name, role = role, owner = owner,
         owner_company = owner_company where name = 'd13.example'`,
      [],
    ],
    [
      "a domain removed",
      [domain("d14.example", { role: "facade_domain", mail_host: "royal_bully" })],
      `delete from public.client_domains where name = 'd14.example'`,
      [
        "A | removed | domain | d14.example (Facade domain; owner: none yet; DNS: none yet; mail: Royal Bully) | ",
      ],
    ],
  ];
  for (const [what, setup, write, want] of domainWrites) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = await newestEntry();
      await db.query(write);
      const rows = await select(
        clientEntry,
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      );
      const got = JSON.stringify(
        rows.map((e) =>
          [
            e.client_id === null ? null : (named[e.client_id] ?? e.client_id),
            e.change,
            e.field,
            e.before,
            e.after,
          ].join(" | "),
        ),
      );
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${messageOf(error)}`);
    }
  }

  try {
    const since = await newestEntry();
    await signedIn(
      `insert into public.client_domains (client_id, name, role, owner)
       values ($1, 'signed-in.example', 'client_site', 'royal_bully')`,
      [A],
    );
    await signedIn(
      `update public.client_domains set role = 'both', mail_host = 'other', mail_company = 'Zoho'
       where name = 'signed-in.example'`,
    );
    await signedIn(`delete from public.client_domains where name = 'signed-in.example'`);
    const rows = await select(
      entry.omit({ before: true }),
      `select change, field, after, changed_by from public.config_changes
       where id > $1 and table_name = 'client_domains' order by id`,
      [since],
    );
    const got = JSON.stringify(rows.map((e) => [e.change, e.field, e.changed_by].join(" | ")));
    const want = JSON.stringify([
      "added | domain | stefan@example.com",
      "changed | domain_role | stefan@example.com",
      "changed | domain_mail | stefan@example.com",
      "removed | domain | stefan@example.com",
    ]);
    if (got !== want) fail(`a domain changed signed in was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`adding, changing or removing a domain signed in failed: ${messageOf(error)}`);
  }
  try {
    await db.query(domain("browser.example"));
  } catch (error) {
    fail(`adding a domain outside the app failed: ${messageOf(error)}`);
  }
  await refusedFromBrowser(
    `update public.client_domains set client_id = '${B}' where name = 'browser.example'`,
    "move a domain to another Client",
  );
  await refusedFromBrowser(
    `insert into public.client_domains (client_id, name, role, created_at)
     values ('${A}', 'old.example', 'client_site', now() - interval '1 year')`,
    "say when a domain was added",
  );

  for (const [what, write, says] of [
    [
      "a domain another Client has",
      domain("browser.example", { client_id: B }),
      "browser.example is already History A, renamed's domain.",
    ],
    [
      "a domain renamed to one another Client has",
      `update public.client_domains set name = 'browser.example' where name = 'd9.example'`,
      "browser.example is already History A, renamed's domain.",
    ],
    ["a domain in capitals", domain("Capitals.example"), null],
    ["a domain that isn't a name", domain("not a domain"), null],
    ["another company not named", domain("unnamed.example", { owner: "other" }), null],
    [
      "a company named for Royal Bully",
      domain("named.example", { owner: "royal_bully", owner_company: "Wix" }),
      null,
    ],
    ["a role that isn't one", domain("role.example", { role: "landing" }), null],
    [
      "another company named Royal Bully",
      domain("rb.example", { owner: "other", owner_company: "Royal Bully" }),
      null,
    ],
    [
      "another company named the Client, in capitals and spaced",
      domain("tc.example", { dns_control: "other", dns_company: " THE  CLIENT " }),
      null,
    ],
    [
      "another company named none yet",
      domain("ny.example", { mail_host: "other", mail_company: "None yet" }),
      null,
    ],
    [
      "a company renamed to Royal Bully",
      `update public.client_domains set owner_company = 'royal bully' where name = 'd13.example'`,
      null,
    ],
    ["the domains truncated", "truncate public.client_domains", null],
  ] satisfies [what: string, write: string, says: string | null][]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch (error) {
      if (says !== null && messageOf(error) !== says)
        fail(`${what} was refused saying "${messageOf(error)}", not "${says}"`);
    }
  }

  for (const change of [
    "update public.config_changes set after = 'x'",
    "delete from public.config_changes",
    "truncate public.config_changes",
  ]) {
    try {
      await db.query(change);
      fail(`a History entry was altered: ${change}`);
    } catch {
      // refused, as it should be
    }
  }

  const J = "00000000-0000-0000-0000-00000000a118";
  const N = "00000000-0000-0000-0000-00000000b118";
  const P = "00000000-0000-0000-0000-00000000c118";
  const jobsNamed: Record<string, string> = { [J]: "J", [N]: "N", [P]: "P" };
  const loggedSince = async (since: number) =>
    (
      await select(
        clientEntry,
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      )
    ).map((e) =>
      [
        e.client_id === null ? null : (jobsNamed[e.client_id] ?? e.client_id),
        e.change,
        e.field,
        e.before,
        e.after,
        e.changed_by,
      ]
        .join(" | ")
        .replace(/ \| $/, ""),
    );
  const lastId = async () =>
    (
      await selectFirst(
        z.object({ id: z.number() }),
        `select coalesce(max(id), 0) as id from public.config_changes`,
      )
    ).id;
  try {
    await db.query(`insert into public.clients (id, name) values ($1, 'Jobs J'), ($2, 'Jobs N')`, [
      J,
      N,
    ]);
  } catch (error) {
    fail(`adding the Jobs CRM check's Clients failed: ${messageOf(error)}`);
  }

  for (const [fn, browser] of [
    ["public.set_jobs_crm_key(uuid, text)", true],
    ["public.remove_jobs_crm_key(uuid)", true],
    ["public.jobs_crm_key_set(uuid)", true],
  ] satisfies [fn: string, browser: boolean][]) {
    try {
      const can = await selectFirst(
        z.object({ signed_in: z.boolean(), anon: z.boolean() }),
        `select has_function_privilege('authenticated', $1, 'execute') as signed_in,
                has_function_privilege('anon', $1, 'execute') as anon`,
        [fn],
      );
      if (can.signed_in !== browser) fail(`a signed-in user can't run ${fn}`);
      if (can.anon) fail(`anon can run ${fn}`);
    } catch (error) {
      fail(`${fn} doesn't exist: ${messageOf(error)}`);
    }
  }

  try {
    const since = await lastId();
    // Passed through, so a column the functions shouldn't answer is still seen.
    const keySet = z.object({ set_at: z.date(), set_by: maybeText }).passthrough();
    const storedKey = z.object({ key: z.string() });
    const [set] = rowsOf(
      keySet,
      await signedIn(`select * from public.set_jobs_crm_key($1, '  sk-first  ')`, [J]),
    );
    const answer = set ?? {};
    if (JSON.stringify(Object.keys(answer).sort()) !== JSON.stringify(["set_at", "set_by"]))
      fail(`setting a Jobs CRM key answered ${JSON.stringify(answer)}, not just when and by whom`);
    if (set?.set_by !== "stefan@example.com") fail(`a key was set by ${String(set?.set_by)}`);
    const read = rowsOf(keySet, await signedIn(`select * from public.jobs_crm_key_set($1)`, [J]));
    if (JSON.stringify(read) !== JSON.stringify([answer]))
      fail(`a set key reads back as ${JSON.stringify(read)}, not ${JSON.stringify([answer])}`);
    const none = rowsOf(keySet, await signedIn(`select * from public.jobs_crm_key_set($1)`, [N]));
    if (none.length !== 0) fail(`a Client with no key reads back ${JSON.stringify(none)}`);
    const stored = await select(
      storedKey,
      `select key from public.jobs_crm_keys where client_id = $1`,
      [J],
    );
    if (stored[0]?.key !== "sk-first") fail(`a key was stored as ${String(stored[0]?.key)}`);

    await signedIn(`select public.set_jobs_crm_key($1, 'sk-second')`, [J]);
    const again = rowsOf(
      keySet,
      await signedIn(`select * from public.set_jobs_crm_key($1, 'sk-second')`, [J]),
    );
    const kept = await select(
      storedKey,
      `select key from public.jobs_crm_keys where client_id = $1`,
      [J],
    );
    if (kept[0]?.key !== "sk-second") fail(`a replaced key was stored as ${String(kept[0]?.key)}`);
    if (!again[0]?.set_at) fail("setting the same key again answered no time");
    await signedIn(`select public.remove_jobs_crm_key($1)`, [J]);
    await signedIn(`select public.remove_jobs_crm_key($1)`, [J]);
    const gone = rowsOf(keySet, await signedIn(`select * from public.jobs_crm_key_set($1)`, [J]));
    if (gone.length !== 0) fail("a removed key still reads as set");

    const got = JSON.stringify(await loggedSince(since));
    const want = JSON.stringify([
      "J | added | jobs_crm_key |  | set | stefan@example.com",
      "J | changed | jobs_crm_key | set | set | stefan@example.com",
      "J | removed | jobs_crm_key | set |  | stefan@example.com",
    ]);
    if (got !== want) fail(`a signed-in user's key changes were logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`setting and removing a Jobs CRM key failed: ${messageOf(error)}`);
  }
  for (const [what, sql, params] of [
    ["read the keys", `select key from public.jobs_crm_keys`, []],
    ["set an empty key", `select public.set_jobs_crm_key($1, '   ')`, [N]],
    ["set a key for a Client that doesn't exist", `select public.set_jobs_crm_key($1, 'sk')`, [P]],
  ] satisfies [what: string, sql: string, params: string[]][]) {
    try {
      await signedIn(sql, params);
      fail(`a signed-in user could ${what}`);
    } catch {
      // refused, as it should be
    }
  }
  await refusedFromBrowser(
    `insert into public.jobs_crm_keys (client_id, key) values ('${N}', 'sk')`,
    "write a key straight to the keys table",
  );

  try {
    const since = await lastId();
    await signedIn(
      `update public.clients
       set jobs_crm = 'AccuLynx', jobs_intake = 'API', jobs_access = 'asked' where id = $1`,
      [N],
    );
    const got = JSON.stringify(await loggedSince(since));
    const want = JSON.stringify([
      "N | changed | jobs_crm |  | AccuLynx | stefan@example.com",
      "N | changed | jobs_intake | unknown | API | stefan@example.com",
      "N | changed | jobs_access | none | asked | stefan@example.com",
    ]);
    if (got !== want) fail(`a signed-in Jobs CRM edit was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`a signed-in user couldn't edit the Jobs CRM: ${messageOf(error)}`);
  }

  const key = (clientId: string, value = "sk-1") =>
    `insert into public.jobs_crm_keys (client_id, key) values ('${clientId}', '${value}')`;
  const jobsWrites: [what: string, setup: string[], write: string, want: string[]][] = [
    [
      "a Client added with its Jobs CRM, how Jobs come in and our access",
      [],
      `insert into public.clients (id, name, jobs_crm, jobs_intake, jobs_access)
       values ('${P}', 'Jobs P', 'Jobber', 'manual export', 'have access')`,
      [
        "P | added | name |  | Jobs P",
        "P | changed | jobs_crm |  | Jobber",
        "P | changed | jobs_intake | unknown | manual export",
        "P | changed | jobs_access | none | have access",
      ],
    ],
    [
      "a Client's Jobs CRM changed",
      [],
      `update public.clients set jobs_crm = 'Housecall Pro' where id = '${N}'`,
      ["N | changed | jobs_crm | AccuLynx | Housecall Pro"],
    ],
    [
      "a Client's Jobs CRM cleared to unknown",
      [],
      `update public.clients set jobs_crm = null where id = '${N}'`,
      ["N | changed | jobs_crm | Housecall Pro | "],
    ],
    [
      "how a Client's Jobs come in changed",
      [],
      `update public.clients set jobs_intake = 'manual export' where id = '${N}'`,
      ["N | changed | jobs_intake | API | manual export"],
    ],
    [
      "our access to a Client's Jobs CRM changed",
      [],
      `update public.clients set jobs_access = 'have access' where id = '${N}'`,
      ["N | changed | jobs_access | asked | have access"],
    ],
    [
      "a Client's Jobs CRM, intake, access and name changed at once",
      [],
      `update public.clients set name = 'Jobs N, renamed', jobs_crm = 'Jobber',
         jobs_intake = 'unknown', jobs_access = 'none' where id = '${N}'`,
      [
        "N | changed | name | Jobs N | Jobs N, renamed",
        "N | changed | jobs_crm |  | Jobber",
        "N | changed | jobs_intake | manual export | unknown",
        "N | changed | jobs_access | have access | none",
      ],
    ],
    [
      "a Client's Jobs CRM written again as it was",
      [],
      `update public.clients set jobs_crm = jobs_crm, jobs_intake = jobs_intake,
         jobs_access = jobs_access where id = '${N}'`,
      [],
    ],
    ["a key added", [], key(J), ["J | added | jobs_crm_key |  | set"]],
    [
      "a key replaced",
      [],
      `update public.jobs_crm_keys set key = 'sk-2' where client_id = '${J}'`,
      ["J | changed | jobs_crm_key | set | set"],
    ],
    [
      "a key written again as it was",
      [],
      `update public.jobs_crm_keys set key = key where client_id = '${J}'`,
      [],
    ],
    [
      "when and by whom a key was set changed",
      [],
      `update public.jobs_crm_keys set set_at = now() - interval '1 day', set_by = 'x@example.com'
       where client_id = '${J}'`,
      [],
    ],
    [
      "a key moved to another Client",
      [],
      `update public.jobs_crm_keys set client_id = '${N}' where client_id = '${J}'`,
      ["J | removed | jobs_crm_key | set | ", "N | added | jobs_crm_key |  | set"],
    ],
    [
      "a key moved to another Client and replaced at once",
      [],
      `update public.jobs_crm_keys set client_id = '${J}', key = 'sk-3' where client_id = '${N}'`,
      ["N | removed | jobs_crm_key | set | ", "J | added | jobs_crm_key |  | set"],
    ],
    [
      "a key removed",
      [],
      `delete from public.jobs_crm_keys where client_id = '${J}'`,
      ["J | removed | jobs_crm_key | set | "],
    ],
  ];
  for (const [what, setup, write, want] of jobsWrites) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = await lastId();
      await db.query(write);
      const got = JSON.stringify(await loggedSince(since));
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
    } catch (error) {
      fail(`${what} failed: ${messageOf(error)}`);
    }
  }
  try {
    const leaked = await selectFirst(
      count,
      `select count(*)::int as n from public.config_changes
       where before like 'sk-%' or after like 'sk-%' or before like '%sk-%' or after like '%sk-%'`,
    );
    if (leaked.n !== 0) fail(`History holds a Jobs CRM key in ${String(leaked.n)} entries`);
  } catch (error) {
    fail(`reading History for keys failed: ${messageOf(error)}`);
  }
  for (const [what, write] of [
    ["the keys truncated", "truncate public.jobs_crm_keys"],
    ["how Jobs come in set to something else", `update public.clients set jobs_intake = 'email'`],
    ["our access set to something else", `update public.clients set jobs_access = 'maybe'`],
    ["a Jobs CRM of only spaces", `update public.clients set jobs_crm = '  ' where id = '${J}'`],
  ] satisfies [what: string, write: string][]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch {
      // refused, as it should be
    }
  }

  const recipientsLog = async (since: number) =>
    await select(
      clientEntry,
      `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 and table_name = 'recipients' order by id`,
      [since],
    );
  const lastEntry = async () =>
    (
      await selectFirst(
        z.object({ id: z.number() }),
        `select coalesce(max(id), 0) as id from public.config_changes`,
      )
    ).id;
  const asText = (e: {
    client_id: string | null;
    change: string;
    field: string | null;
    before: string | null;
    after: string | null;
  }) =>
    [
      e.client_id === null ? "Global" : (named[e.client_id] ?? e.client_id),
      e.change,
      e.field,
      e.before,
      e.after,
    ].join(" | ");
  try {
    const since = await lastEntry();
    const added = await signedIn(
      `insert into public.recipients (name, how, address, channels)
       values ('Sam', 'text', '(214) 555-0199', '{call,text}') returning id`,
    );
    const { id } = firstOf(newId, added);
    await signedIn(`update public.recipients set channels = '{call,text,form}' where id = $1`, [
      id,
    ]);
    await signedIn(`update public.recipients set switched_on = false where id = $1`, [id]);
    const rows = await recipientsLog(since);
    const got = JSON.stringify(rows.map(asText));
    const want = JSON.stringify([
      "Global | added | recipient |  | Sam · text (214) 555-0199 · call, text · on",
      "Global | changed | channels | Sam (call, text) | Sam (call, text, form)",
      "Global | changed | switched_on | Sam (on) | Sam (off)",
    ]);
    if (got !== want) fail(`a Global recipient's History from the browser is ${got}, not ${want}`);
    if (rows.some((e) => e.changed_by !== "stefan@example.com"))
      fail("a Global recipient's change from the browser didn't name who made it");
  } catch (error) {
    fail(`a signed-in user couldn't add and change a Global recipient: ${messageOf(error)}`);
  }
  try {
    await db.query(`insert into public.recipients (client_id, name, how, address)
      values ('${A}', 'Owner A', 'email', 'owner@a.example')`);
  } catch (error) {
    fail(`a Client's recipient couldn't be added outside the app: ${messageOf(error)}`);
  }
  await refusedFromBrowser(
    `update public.recipients set client_id = '${A}' where name = 'Sam'`,
    "move a Global recipient to a Client",
  );
  await refusedFromBrowser(
    `update public.recipients set created_at = now() where name = 'Sam'`,
    "change when a recipient was added",
  );
  await refusedFromBrowser(
    `delete from public.recipients where name = 'Sam'`,
    "remove a Global recipient",
  );
  for (const [what, values] of [
    ["an email address with no @", "'email', 'michael.agency.example', '{email}'"],
    ["an email address with a space", "'email', 'michael @agency.example', '{email}'"],
    ["a phone number of 9 digits", "'text', '214 555 019', '{text}'"],
    ["a phone number of words", "'text', 'call Michael', '{text}'"],
    ["no Channel", "'email', 'm2@agency.example', '{}'"],
    ["an unknown Channel", "'email', 'm3@agency.example', '{fax}'"],
    ["no name", "'email', 'm4@agency.example', '{email}'"],
  ] satisfies [what: string, values: string][]) {
    try {
      const name = what === "no name" ? "'  '" : "'Bad'";
      await signedIn(
        `insert into public.recipients (name, how, address, channels) values (${name}, ${values})`,
      );
      fail(`a recipient with ${what} was saved`);
    } catch {
      // refused, as it should be
    }
  }

  const recipient = (name: string, clientId: string | null = null) =>
    `insert into public.recipients (client_id, name, how, address, channels)
     values (${clientId === null ? "null" : `'${clientId}'`}, '${name}', 'email', '${name}@r.example', '{form}')`;
  const recipientWrites: [what: string, setup: string[], write: string, want: string[]][] = [
    [
      "a Global recipient added",
      [],
      recipient("r1"),
      ["Global | added | recipient |  | r1 · email r1@r.example · form · on"],
    ],
    [
      "a Client's recipient added, switched off, with every Channel by default",
      [],
      `insert into public.recipients (client_id, name, how, address, switched_on)
       values ('${A}', 'r2', 'text', '2145550102', false)`,
      ["A | added | recipient |  | r2 · text 2145550102 · call, text, email, form, chat · off"],
    ],
    [
      "a recipient renamed",
      [recipient("r3")],
      `update public.recipients set name = 'r3b' where name = 'r3'`,
      ["Global | changed | name | r3 | r3b"],
    ],
    [
      "a recipient's address changed",
      [recipient("r4")],
      `update public.recipients set address = 'r4b@r.example' where name = 'r4'`,
      ["Global | changed | address | r4 (r4@r.example) | r4 (r4b@r.example)"],
    ],
    [
      "a recipient's Channels changed",
      [recipient("r5")],
      `update public.recipients set channels = '{form,chat}' where name = 'r5'`,
      ["Global | changed | channels | r5 (form) | r5 (form, chat)"],
    ],
    [
      "a Client's recipient switched off",
      [recipient("r6", A)],
      `update public.recipients set switched_on = false where name = 'r6'`,
      ["A | changed | switched_on | r6 (on) | r6 (off)"],
    ],
    [
      "every column of a recipient changed at once",
      [recipient("r7")],
      `update public.recipients set name = 'r7b', how = 'text', address = '(214) 555-0107',
         channels = '{text}', switched_on = false
       where name = 'r7'`,
      [
        "Global | changed | name | r7 | r7b",
        "Global | changed | how | r7 (email) | r7b (text)",
        "Global | changed | address | r7 (r7@r.example) | r7b ((214) 555-0107)",
        "Global | changed | channels | r7 (form) | r7b (text)",
        "Global | changed | switched_on | r7 (on) | r7b (off)",
      ],
    ],
    [
      "a Global recipient moved to a Client",
      [recipient("r8")],
      `update public.recipients set client_id = '${A}' where name = 'r8'`,
      [
        "Global | removed | recipient | r8 · email r8@r.example · form · on | ",
        "A | added | recipient |  | r8 · email r8@r.example · form · on",
      ],
    ],
    [
      "a Client's recipient moved to Global and switched off",
      [recipient("r9", A)],
      `update public.recipients set client_id = null, switched_on = false where name = 'r9'`,
      [
        "A | removed | recipient | r9 · email r9@r.example · form · on | ",
        "Global | added | recipient |  | r9 · email r9@r.example · form · off",
      ],
    ],
    [
      "a recipient moved to another Client and renamed",
      [recipient("r10", A)],
      `update public.recipients set client_id = '${B}', name = 'r10b' where name = 'r10'`,
      [
        "A | removed | recipient | r10 · email r10@r.example · form · on | ",
        "B | added | recipient |  | r10b · email r10@r.example · form · on",
      ],
    ],
    [
      "a recipient given a new id",
      [recipient("r11")],
      `update public.recipients set id = gen_random_uuid() where name = 'r11'`,
      [
        "Global | removed | recipient | r11 · email r11@r.example · form · on | ",
        "Global | added | recipient |  | r11 · email r11@r.example · form · on",
      ],
    ],
    [
      "when a recipient was added changed",
      [recipient("r12")],
      `update public.recipients set created_at = now() - interval '1 day' where name = 'r12'`,
      [],
    ],
    [
      "a recipient written again as it was",
      [recipient("r13")],
      `update public.recipients set name = name, how = how, address = address,
         channels = channels, switched_on = switched_on
       where name = 'r13'`,
      [],
    ],
    [
      "a Global recipient removed",
      [recipient("r14")],
      `delete from public.recipients where name = 'r14'`,
      ["Global | removed | recipient | r14 · email r14@r.example · form · on | "],
    ],
    [
      "a Client's recipient removed",
      [recipient("r15", B)],
      `delete from public.recipients where name = 'r15'`,
      ["B | removed | recipient | r15 · email r15@r.example · form · on | "],
    ],
  ];
  for (const [what, setup, write, want] of recipientWrites) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = await lastEntry();
      await db.query(write);
      const rows = await recipientsLog(since);
      const got = JSON.stringify(rows.map(asText));
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${messageOf(error)}`);
    }
  }
  try {
    await db.query("truncate public.recipients");
    fail("the recipients truncated wasn't refused, and goes unlogged");
  } catch {
    // refused, as it should be
  }

  try {
    await db.query(`delete from public.recipients where client_id is null`);
    await db.query(`update public.global_settings set forward_to = '{}'`);
    const none = await select(
      z.object({}),
      `select 1 from public.recipients where client_id is null`,
    );
    if (none.length > 0) fail("an empty Global forward seeded a recipient");
    await db.query(`update public.global_settings set forward_to = '{copies@agency.example}'`);
    await db.query(`update public.global_settings set forward_to = '{other@agency.example}'`);
    const seeded = await select(
      recipientRow,
      `select name, how, address, channels, switched_on from public.recipients
       where client_id is null`,
    );
    const got = JSON.stringify(seeded);
    const want = JSON.stringify([
      {
        name: "Michael",
        how: "email",
        address: "copies@agency.example",
        channels: ["call", "text", "email", "form", "chat"],
        switched_on: true,
      },
    ]);
    if (got !== want) fail(`the server read seeded the Global recipients as ${got}, not ${want}`);
  } catch (error) {
    fail(`the server read's Global forward didn't seed the recipients: ${messageOf(error)}`);
  }

  const C = "00000000-0000-0000-0000-00000000e116";
  const D = "00000000-0000-0000-0000-00000000f116";
  named[C] = "C";
  named[D] = "D";
  const clientRecipientsLog = async (since: number) =>
    await select(
      clientEntry,
      `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 and table_name in ('recipients', 'global_recipients_off') order by id`,
      [since],
    );
  const ownRecipients = async (clientId: string) =>
    await select(
      recipientRow,
      `select name, how, address, channels, switched_on from public.recipients
         where client_id = $1 order by created_at, name`,
      [clientId],
    );
  const theClient = (address: string) => ({
    name: "the Client",
    how: "email",
    address,
    channels: ["form"],
    switched_on: true,
  });

  try {
    const got = JSON.stringify(await ownRecipients(C));
    const want = JSON.stringify([theClient("owner@e116.example")]);
    if (got !== want)
      fail(`a Client with an Own email started its recipients as ${got}, not ${want}`);
    const logged = JSON.stringify(
      (await clientRecipientsLog(0)).filter((e) => e.client_id === C).map(asText),
    );
    const wantLog = JSON.stringify([
      "C | added | recipient |  | the Client · email owner@e116.example · form · on",
    ]);
    if (logged !== wantLog) fail(`the Client's recipient was logged as ${logged}, not ${wantLog}`);
  } catch (error) {
    fail(`a Client's recipient from its Own email failed: ${messageOf(error)}`);
  }

  try {
    await db.query(`insert into public.clients (id, name) values ($1, 'Recipients D')`, [D]);
    const since = await lastEntry();
    await signedIn(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'owner@d.example')`,
      [D],
    );
    await signedIn(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'boss@d.example'), ($1, 'own_phone', '(214) 555-0161')`,
      [D],
    );
    const rows = await clientRecipientsLog(since);
    const got = JSON.stringify(rows.map(asText));
    const want = JSON.stringify([
      "D | added | recipient |  | the Client · email owner@d.example · form · on",
    ]);
    if (got !== want) fail(`an Own email added in the app gave the recipients ${got}, not ${want}`);
    if (rows.some((e) => e.changed_by !== "stefan@example.com"))
      fail("the Client's recipient from an Own email added in the app didn't name who added it");
    const list = JSON.stringify(await ownRecipients(D));
    if (list !== JSON.stringify([theClient("owner@d.example")]))
      fail(`a second Own email or an Own phone changed the Client's recipients to ${list}`);
  } catch (error) {
    fail(`an Own email added in the app didn't give the Client its recipient: ${messageOf(error)}`);
  }

  const E = "00000000-0000-0000-0000-00000000d116";
  named[E] = "E";
  named["00000000-0000-0000-0000-00000000c116"] = "C2";
  try {
    const got = JSON.stringify(await ownRecipients("00000000-0000-0000-0000-00000000c116"));
    const want = JSON.stringify([
      {
        name: "Office",
        how: "text",
        address: "(214) 555-0162",
        channels: ["text"],
        switched_on: true,
      },
      theClient("owner@c116.example"),
    ]);
    if (got !== want)
      fail(
        `a Client with an Own email and a recipient started its recipients as ${got}, not ${want}`,
      );
  } catch (error) {
    fail(`a Client with a recipient and an Own email before the list failed: ${messageOf(error)}`);
  }
  try {
    const got = JSON.stringify(await ownRecipients("00000000-0000-0000-0000-0000000bf116"));
    const want = JSON.stringify([theClient("owner@bf116.example")]);
    if (got !== want)
      fail(
        `a Client whose first Own email isn't an address started its recipients as ${got}, not ${want}`,
      );
  } catch (error) {
    fail(`a Client whose first Own email isn't an address failed: ${messageOf(error)}`);
  }
  try {
    await db.query(`insert into public.clients (id, name) values ($1, 'Recipients E')`, [E]);
    await signedIn(
      `insert into public.recipients (client_id, name, how, address, channels)
       values ($1, 'Office', 'text', '(214) 555-0163', '{text}')`,
      [E],
    );
    const since = await lastEntry();
    await signedIn(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'owner@e.example')`,
      [E],
    );
    const got = JSON.stringify((await clientRecipientsLog(since)).map(asText));
    const want = JSON.stringify([
      "E | added | recipient |  | the Client · email owner@e.example · form · on",
    ]);
    if (got !== want)
      fail(`an Own email added beside another recipient gave the recipients ${got}, not ${want}`);
    await signedIn(`delete from public.recipients where client_id = $1 and name = 'the Client'`, [
      E,
    ]);
    await signedIn(`delete from public.client_contacts where client_id = $1`, [E]);
    await signedIn(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'again@e.example')`,
      [E],
    );
    const list = (await ownRecipients(E)).map((r) => r.name);
    if (JSON.stringify(list) !== JSON.stringify(["Office"]))
      fail(`an Own email added after the Client's recipient was removed left ${list.join(",")}`);
  } catch (error) {
    fail(`an Own email added beside another recipient failed: ${messageOf(error)}`);
  }

  const F = "00000000-0000-0000-0000-00000000a116";
  const G = "00000000-0000-0000-0000-00000000b116";
  const H = "00000000-0000-0000-0000-0000000ab116";
  named[F] = "F";
  named[G] = "G";
  named[H] = "H";
  try {
    await db.query(`insert into public.clients (id, name) values ($1, 'Recipients F')`, [F]);
    await db.query(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_email', 'owner.client.example')`,
      [F],
    );
    const recipientsBefore = JSON.stringify(await ownRecipients(F));
    if (recipientsBefore !== "[]")
      fail(`an Own email that isn't an address gave the recipients ${recipientsBefore}`);
    const since = await lastEntry();
    await signedIn(
      `update public.client_contacts set value = 'owner@client.example'
       where client_id = $1 and kind = 'own_email'`,
      [F],
    );
    const rows = await clientRecipientsLog(since);
    const got = JSON.stringify(rows.map(asText));
    const want = JSON.stringify([
      "F | added | recipient |  | the Client · email owner@client.example · form · on",
    ]);
    if (got !== want)
      fail(`an Own email corrected in the app gave the recipients ${got}, not ${want}`);
    if (rows.some((e) => e.changed_by !== "stefan@example.com"))
      fail("the Client's recipient from an Own email corrected in the app didn't name who did it");
    await signedIn(
      `update public.client_contacts set value = 'boss@client.example'
       where client_id = $1 and kind = 'own_email'`,
      [F],
    );
    await signedIn(`delete from public.recipients where client_id = $1`, [F]);
    await signedIn(
      `update public.client_contacts set value = 'again@client.example'
       where client_id = $1 and kind = 'own_email'`,
      [F],
    );
    const list = JSON.stringify(await ownRecipients(F));
    if (list !== "[]")
      fail(`an Own email changed after the Client's recipient was added or removed left ${list}`);
  } catch (error) {
    fail(
      `an Own email corrected in the app didn't give the Client its recipient: ${messageOf(error)}`,
    );
  }
  try {
    await db.query(`insert into public.clients (id, name) values ($1, 'Recipients G')`, [G]);
    await db.query(`insert into public.clients (id, name) values ($1, 'Recipients H')`, [H]);
    await db.query(
      `insert into public.client_contacts (client_id, kind, value)
       values ($1, 'own_phone', '(214) 555-0170'), ($2, 'own_email', 'owner@h.example')`,
      [G, F],
    );
    await db.query(
      `update public.client_contacts set kind = 'own_email', value = 'office@g.example'
       where client_id = $1 and kind = 'own_phone'`,
      [G],
    );
    await db.query(
      `update public.client_contacts set client_id = $1 where value = 'owner@h.example'`,
      [H],
    );
    const got = JSON.stringify([
      await ownRecipients(F),
      await ownRecipients(G),
      await ownRecipients(H),
    ]);
    const want = JSON.stringify([
      [],
      [theClient("office@g.example")],
      [theClient("owner@h.example")],
    ]);
    if (got !== want)
      fail(`an Own email turned or moved outside the app gave the recipients ${got}, not ${want}`);
  } catch (error) {
    fail(`an Own email turned or moved outside the app failed: ${messageOf(error)}`);
  }

  try {
    const since = await lastEntry();
    const added = await signedIn(
      `insert into public.recipients (client_id, name, how, address, channels)
       values ($1, 'Office', 'text', '(214) 555-0160', '{call,text}') returning id`,
      [D],
    );
    const { id } = firstOf(newId, added);
    await signedIn(`update public.recipients set channels = '{text}' where id = $1`, [id]);
    await signedIn(`update public.recipients set switched_on = false where id = $1`, [id]);
    await signedIn(`delete from public.recipients where id = $1`, [id]);
    const rows = await clientRecipientsLog(since);
    const got = JSON.stringify(rows.map(asText));
    const want = JSON.stringify([
      "D | added | recipient |  | Office · text (214) 555-0160 · call, text · on",
      "D | changed | channels | Office (call, text) | Office (text)",
      "D | changed | switched_on | Office (on) | Office (off)",
      "D | removed | recipient | Office · text (214) 555-0160 · text · off | ",
    ]);
    if (got !== want)
      fail(`a Client's recipient's History from the browser is ${got}, not ${want}`);
    if (rows.some((e) => e.changed_by !== "stefan@example.com"))
      fail("a Client's recipient's change from the browser didn't name who made it");
  } catch (error) {
    fail(
      `a signed-in user couldn't add, change and remove a Client's recipient: ${messageOf(error)}`,
    );
  }
  await refusedFromBrowser(
    `update public.recipients set client_id = '${B}' where client_id = '${D}'`,
    "move a Client's recipient to another Client",
  );
  await refusedFromBrowser(
    `update public.recipients set client_id = null where client_id = '${D}'`,
    "make a Client's recipient Global",
  );

  try {
    const since = await lastEntry();
    await signedIn(
      `insert into public.global_recipients_off (client_id, recipient_id)
       select $1, id from public.recipients where client_id is null and name = 'Michael'`,
      [D],
    );
    await signedIn(`delete from public.global_recipients_off where client_id = $1`, [D]);
    const rows = await clientRecipientsLog(since);
    const got = JSON.stringify(rows.map(asText));
    const want = JSON.stringify([
      "D | changed | from_global | Michael (on) | Michael (off)",
      "D | changed | from_global | Michael (off) | Michael (on)",
    ]);
    if (got !== want) fail(`switching Michael off for a Client was logged as ${got}, not ${want}`);
    if (rows.some((e) => e.changed_by !== "stefan@example.com"))
      fail("switching a Global recipient off for a Client didn't name who did it");
  } catch (error) {
    fail(
      `a signed-in user couldn't switch a Global recipient off for a Client: ${messageOf(error)}`,
    );
  }
  await refusedFromBrowser(
    `insert into public.global_recipients_off (client_id, recipient_id)
     select '${D}', id from public.recipients where client_id = '${D}'`,
    "switch a Client's own recipient off as if it were Global",
  );
  try {
    await db.query(`insert into public.global_recipients_off (client_id, recipient_id)
      select '${D}', id from public.recipients where client_id is null and name = 'Michael'`);
  } catch (error) {
    fail(`a Global recipient couldn't be switched off outside the app: ${messageOf(error)}`);
  }
  await refusedFromBrowser(
    `update public.global_recipients_off set client_id = '${B}' where client_id = '${D}'`,
    "move a Global recipient's switch-off to another Client",
  );

  const global = (name: string) =>
    `insert into public.recipients (name, how, address) values ('${name}', 'email', '${name}@g.example')`;
  const off = (clientId: string, name: string) =>
    `insert into public.global_recipients_off (client_id, recipient_id)
     select '${clientId}', id from public.recipients where name = '${name}'`;
  const offWrites: [what: string, setup: string[], write: string, want: string[]][] = [
    [
      "a Global recipient switched off for a Client",
      [global("g1")],
      off(A, "g1"),
      ["A | changed | from_global | g1 (on) | g1 (off)"],
    ],
    [
      "a Global recipient switched back on for a Client",
      [global("g2"), off(A, "g2")],
      `delete from public.global_recipients_off
       where recipient_id = (select id from public.recipients where name = 'g2')`,
      ["A | changed | from_global | g2 (off) | g2 (on)"],
    ],
    [
      "a switch-off moved to another Client",
      [global("g3"), off(A, "g3")],
      `update public.global_recipients_off set client_id = '${B}'
       where recipient_id = (select id from public.recipients where name = 'g3')`,
      [
        "A | changed | from_global | g3 (off) | g3 (on)",
        "B | changed | from_global | g3 (on) | g3 (off)",
      ],
    ],
    [
      "a switch-off pointed at another Global recipient",
      [global("g4"), global("g5"), off(A, "g4")],
      `update public.global_recipients_off
       set recipient_id = (select id from public.recipients where name = 'g5')
       where recipient_id = (select id from public.recipients where name = 'g4')`,
      [
        "A | changed | from_global | g4 (off) | g4 (on)",
        "A | changed | from_global | g5 (on) | g5 (off)",
      ],
    ],
    [
      "a switch-off moved to another Client and recipient at once",
      [global("g6"), global("g7"), off(A, "g6")],
      `update public.global_recipients_off
       set client_id = '${B}', recipient_id = (select id from public.recipients where name = 'g7')
       where recipient_id = (select id from public.recipients where name = 'g6')`,
      [
        "A | changed | from_global | g6 (off) | g6 (on)",
        "B | changed | from_global | g7 (on) | g7 (off)",
      ],
    ],
    [
      "when a switch-off was made changed",
      [global("g8"), off(A, "g8")],
      `update public.global_recipients_off set created_at = now() - interval '1 day'
       where recipient_id = (select id from public.recipients where name = 'g8')`,
      [],
    ],
    [
      "a switch-off written again as it was",
      [global("g9"), off(A, "g9")],
      `update public.global_recipients_off set client_id = client_id, recipient_id = recipient_id
       where recipient_id = (select id from public.recipients where name = 'g9')`,
      [],
    ],
  ];
  for (const [what, setup, write, want] of offWrites) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = await lastEntry();
      await db.query(write);
      const rows = await clientRecipientsLog(since);
      const got = JSON.stringify(rows.map(asText));
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${messageOf(error)}`);
    }
  }
  for (const [what, write] of [
    ["a Client's own recipient switched off as if Global", off(A, "Owner A")],
    [
      "a switch-off pointed at a Client's own recipient",
      `update public.global_recipients_off
       set recipient_id = (select id from public.recipients where name = 'Owner A')
       where recipient_id = (select id from public.recipients where name = 'g1')`,
    ],
    ["a Global recipient switched off twice for one Client", off(A, "g1")],
    [
      "a Global recipient that is off for a Client removed",
      `delete from public.recipients where name = 'g1'`,
    ],
    [
      "a Global recipient that is off for a Client moved to a Client",
      `update public.recipients set client_id = '${B}' where name = 'g1'`,
    ],
    ["the switch-offs truncated", "truncate public.global_recipients_off"],
    // One statement, so no check before it sees the other half.
    [
      "a Global recipient removed with its switch-offs in one statement",
      `with removed as (
         delete from public.global_recipients_off
         where recipient_id = (select id from public.recipients where name = 'g1')
         returning recipient_id)
       delete from public.recipients r using removed where r.id = removed.recipient_id`,
    ],
    [
      "a switch-off pointed away from a Global recipient removed in the same statement",
      `with moved as (
         update public.global_recipients_off
         set recipient_id = (select id from public.recipients where name = 'g5')
         where recipient_id = (select id from public.recipients where name = 'g1')
         returning 1)
       delete from public.recipients where name = 'g1'`,
    ],
    [
      "a Global recipient switched off and moved to a Client in one statement",
      `with switched as (${off(B, "g2")} returning 1)
       update public.recipients set client_id = '${B}' where name = 'g2'`,
    ],
  ] satisfies [what: string, write: string][]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch {
      // refused, as it should be
    }
  }

  const jobsClient = "00000000-0000-0000-0000-00000000a226";
  await db.query(`insert into public.clients (id, name) values ($1, 'Jobs check')`, [jobsClient]);
  const jobRow = (id: string, status: string, readAt: string) => {
    const payload = { id, work_status: status, total_amount: 12345 };
    return {
      client_id: jobsClient,
      jobs_crm: "Housecall Pro",
      crm_job_id: id,
      source: "file",
      source_name: "Made-up export",
      read_at: readAt,
      body: JSON.stringify(payload),
      payload,
    };
  };
  const jobStatus = z.object({ status: maybeText });
  const jobCount = async () =>
    (await selectFirst(count, `select count(*)::int as n from public.jobs`)).n;
  const storeJobs = async (rows: object[]) => {
    const jobsBefore = await jobCount();
    const reported = (
      await selectFirst(storedCount, `select public.store_jobs($1::jsonb) as stored`, [
        JSON.stringify(rows),
      ])
    ).stored;
    const added = (await jobCount()) - jobsBefore;
    if (added !== reported)
      fail(`store_jobs reported ${String(reported)} Job(s) stored, but ${String(added)} were`);
    return added;
  };
  try {
    const first = [
      jobRow("job_1", "scheduled", "2026-11-01T12:00:00Z"),
      jobRow("job_2", "scheduled", "2026-11-01T12:00:00Z"),
      jobRow("job_2", "scheduled", "2026-11-01T12:00:00Z"),
    ];
    const storedJobs = await storeJobs(first);
    if (storedJobs !== 2) fail(`store_jobs stored ${String(storedJobs)} of 2 Jobs`);
    const again = await storeJobs(first);
    if (again !== 0) fail(`storing the same Jobs again stored ${String(again)}`);
    const later = await storeJobs([
      jobRow("job_1", "complete rated", "2026-11-02T12:00:00Z"),
      jobRow("job_2", "scheduled", "2026-11-02T12:00:00Z"),
    ]);
    if (later !== 2)
      fail(`two Jobs read again, one with a new status, stored ${String(later)} of 2`);
    const rows = await select(
      jobStatus,
      `select payload ->> 'work_status' as status from public.jobs
       where crm_job_id = 'job_1' order by read_at`,
    );
    if (JSON.stringify(rows.map((r) => r.status)) !== '["scheduled","complete rated"]')
      fail(`a Job read again lost what it said before: ${JSON.stringify(rows)}`);
    await storeJobs([jobRow("job_3", "scheduled", "2026-11-01T12:00:00Z")]);
    await storeJobs([jobRow("job_3", "scheduled", "2026-11-03T12:00:00Z")]);
    const backfill = await storeJobs([jobRow("job_3", "complete", "2026-11-02T12:00:00Z")]);
    if (backfill !== 1) fail(`an older export of a changed Job stored ${String(backfill)} of 1`);
    const current = async (id: string) =>
      (
        await select(
          jobStatus,
          `select payload ->> 'work_status' as status from public.jobs where crm_job_id = $1
           order by read_at desc, stored_at desc limit 1`,
          [id],
        )
      )[0]?.status;
    if ((await current("job_3")) !== "scheduled")
      fail(
        `an older export loaded late became job_3's current version: ${String(await current("job_3"))}`,
      );
    await storeJobs([jobRow("job_4", "complete", "2026-11-04T12:00:00.123456Z")]);
    await storeJobs([jobRow("job_4", "scheduled", "2026-11-04T12:00:00.123123Z")]);
    if ((await current("job_4")) !== "complete")
      fail(`a read a few microseconds older became job_4's current version`);
    const reload = await storeJobs([
      jobRow("job_3", "scheduled", "2026-11-01T12:00:00Z"),
      jobRow("job_3", "scheduled", "2026-11-03T12:00:00Z"),
      jobRow("job_3", "complete", "2026-11-02T12:00:00Z"),
      jobRow("job_4", "complete", "2026-11-04T12:00:00.123456Z"),
      jobRow("job_4", "scheduled", "2026-11-04T12:00:00.123123Z"),
    ]);
    if (reload !== 0) fail(`loading job_3's and job_4's reads again stored ${String(reload)}`);
  } catch (error) {
    fail(`a Job was refused: ${messageOf(error)}`);
  }
  for (const change of [
    "update public.jobs set source = 'API'",
    "delete from public.jobs",
    "truncate public.jobs",
  ]) {
    try {
      await db.query(change);
      fail(`a stored Job was changed: ${change}`);
    } catch {
      // refused, as it should be
    }
  }
  try {
    const can = await selectFirst(
      z.object({ signed_in: z.boolean(), anon: z.boolean() }),
      `select has_function_privilege('authenticated', $1, 'execute') as signed_in,
              has_function_privilege('anon', $1, 'execute') as anon`,
      ["public.store_jobs(jsonb)"],
    );
    if (can.signed_in || can.anon) fail("a browser role can store Jobs");
  } catch (error) {
    fail(`store_jobs's grants couldn't be read: ${messageOf(error)}`);
  }

  const syncRow = (kind: string, id: string, payload: object, readAt = "2026-11-06T09:00:00Z") => ({
    kind,
    callsling_id: id,
    feed: "sync",
    read_at: readAt,
    body: JSON.stringify(payload),
    payload,
  });
  const numberRow = (id: string, companyId: number, readAt?: string) =>
    syncRow(
      "tracking_number",
      id,
      {
        tracking_number_id: Number(id),
        tracking_phone_number: `+1555${id}`,
        company_id: companyId,
      },
      readAt,
    );
  const companyRow = (id: string, name: string, readAt?: string) =>
    syncRow("company", id, { company_id: Number(id), company_name: name }, readAt);
  const storeSynced = async (rows: object[]) =>
    (
      await selectFirst(
        storedCount,
        `select public.store_callsling_api_rows($1::jsonb) as stored`,
        [JSON.stringify(rows)],
      )
    ).stored;
  const deliver = (
    number: string,
    companyId: string,
    companyName: string | null,
    { phone = true, receivedAt = null }: { phone?: boolean; receivedAt?: string | null } = {},
  ) => {
    const json = JSON.stringify({
      event: "user.call",
      call: {
        tracking_number_id: Number(number),
        ...(phone ? { tracking_phone_number: `+1555${number}` } : {}),
        company: { company_name: companyName, company_id: Number(companyId) },
      },
    });
    return db.query(
      `insert into public.callsling_deliveries (headers, body, payload, received_at)
       values ('{}', $1, $2::jsonb, coalesce($3::timestamptz, now()))`,
      [json, json, receivedAt],
    );
  };
  const companyOf = async (id: string) =>
    (
      await select(
        z.object({ company_name: z.string(), client_id: maybeText }),
        `select company_name, client_id from public.callsling_companies where company_id = $1`,
        [id],
      )
    )[0] ?? null;
  const numberOf = async (id: string) =>
    (
      await select(
        z.object({ phone_number: z.string(), company_id: maybeText, source: maybeText }),
        `select phone_number, company_id, source from public.callsling_numbers
         where tracking_number_id = $1`,
        [id],
      )
    )[0] ?? null;
  const fillIn = async () =>
    (
      await selectFirst(
        z.object({ filled: z.number() }),
        `select public.fill_in_callsling_numbers_and_companies() as filled`,
      )
    ).filled;

  try {
    await deliver("1570002", "157002", "Delivered Co");
    const stored = await storeSynced([
      numberRow("1570001", 157001),
      numberRow("1570002", 157002),
      numberRow("1570003", 43639),
    ]);
    if (stored !== 3) fail(`tracking numbers naming companies stored ${String(stored)} of 3`);
    const unknownCompany = JSON.stringify(await companyOf("157001"));
    if (unknownCompany !== JSON.stringify({ company_name: "Company 157001", client_id: null }))
      fail(`a tracking number's unknown company was added as ${unknownCompany}`);
    const delivered = JSON.stringify(await companyOf("157002"));
    if (delivered !== JSON.stringify({ company_name: "Delivered Co", client_id: null }))
      fail(`a company a delivery named was added as ${delivered}`);
    const linkedCompany = await companyOf("43639");
    if (linkedCompany?.company_name !== "Drainiacz" || linkedCompany.client_id === null)
      fail(`a tracking number changed a linked company: ${JSON.stringify(linkedCompany)}`);
    if ((await numberOf("1570001"))?.company_id !== "157001")
      fail("a tracking number wasn't given its company");

    await storeSynced([companyRow("157001", "Listed Co", "2026-11-06T10:00:00Z")]);
    const listedCompany = JSON.stringify(await companyOf("157001"));
    if (listedCompany !== JSON.stringify({ company_name: "Listed Co", client_id: null }))
      fail(`CallSling's company list didn't replace the stand-in name: ${listedCompany}`);
    await storeSynced([companyRow("157002", "Other Name", "2026-11-06T10:00:00Z")]);
    if ((await companyOf("157002"))?.company_name !== "Delivered Co")
      fail("a company's recorded name was overwritten");
  } catch (error) {
    fail(`a tracking number's company wasn't added: ${messageOf(error)}`);
  }

  try {
    await db.exec(`alter table public.callsling_deliveries disable trigger record_callsling_number;
      alter table public.callsling_api_rows disable trigger record_callsling_api_number_or_company;`);
    await deliver("1570010", "157010", "Missed Delivery Co");
    const missed = [numberRow("1570011", 157011), companyRow("157012", "Missed API Co")];
    await storeSynced(missed);
    await db.query(`insert into public.callsling_numbers (tracking_number_id, phone_number, source)
      values ('1570030', '+15550000030', 'Call tracking'), ('1570031', '+15550000031', null)`);
    await deliver("1570030", "157030", "No Phone Co", { phone: false });
    await storeSynced([numberRow("1570031", 157031, "2026-11-06T09:00:00Z")]);
    await deliver("1570032", "157032", "Older Co", { receivedAt: "2026-11-06T09:00:00Z" });
    await deliver("1570033", "157033", "Nowhere Co", { phone: false });
    await db.exec(`alter table public.callsling_deliveries enable trigger record_callsling_number;
      alter table public.callsling_api_rows enable trigger record_callsling_api_number_or_company;`);
    await storeSynced([numberRow("1570031", 0, "2026-11-06T10:00:00Z")]);
    await deliver("1570032", "0", null, { receivedAt: "2026-11-06T10:00:00Z" });
    if ((await numberOf("1570032"))?.company_id !== null)
      fail("the check's newer delivery for 1570032 already gave it a company");
    if ((await storeSynced(missed)) !== 0) fail("the missed API rows were stored again");
    if (await numberOf("1570011")) fail("the check's missed number was there before the fill-in");

    await db.query(`insert into public.callsling_numbers (tracking_number_id, phone_number,
        company_id, source) values ('1570020', '+15550000020', '157020', 'Google Organic'),
        ('1570021', '+15550000021', null, 'Yard sign')`);
    await deliver("1570020", "157099", "Moved Co");
    await storeSynced([numberRow("1570020", 157098), numberRow("1570021", 157022)]);

    const filled = await fillIn();
    if (!(filled > 0)) fail(`the fill-in filled in ${String(filled)}`);
    const want = {
      1570010: { phone_number: "+15551570010", company_id: "157010", source: null },
      1570011: { phone_number: "+15551570011", company_id: "157011", source: null },
      1570020: { phone_number: "+15550000020", company_id: "157020", source: "Google Organic" },
      1570021: { phone_number: "+15550000021", company_id: "157022", source: "Yard sign" },
      1570030: { phone_number: "+15550000030", company_id: "157030", source: "Call tracking" },
      1570031: { phone_number: "+15550000031", company_id: "157031", source: null },
      1570032: { phone_number: "+15551570032", company_id: "157032", source: null },
    };
    for (const [id, number] of Object.entries(want)) {
      const got = JSON.stringify(await numberOf(id));
      if (got !== JSON.stringify(number)) fail(`after the fill-in, number ${id} is ${got}`);
    }
    for (const [id, name] of [
      ["157011", "Company 157011"],
      ["157012", "Missed API Co"],
    ] satisfies [id: string, name: string][]) {
      const got = JSON.stringify(await companyOf(id));
      if (got !== JSON.stringify({ company_name: name, client_id: null }))
        fail(`after the fill-in, company ${id} is ${got}`);
    }
    if (await numberOf("1570033")) fail("the fill-in added a number with no phone number");
    if ((await companyOf("43639"))?.company_name !== "Drainiacz")
      fail("the fill-in renamed a linked company");
    const again = await fillIn();
    if (again !== 0) fail(`the fill-in run again filled in ${String(again)}`);
  } catch (error) {
    fail(`the fill-in failed: ${messageOf(error)}`);
  }
  try {
    const can = await selectFirst(
      z.object({ signed_in: z.boolean(), anon: z.boolean() }),
      `select has_function_privilege('authenticated', $1, 'execute') as signed_in,
              has_function_privilege('anon', $1, 'execute') as anon`,
      ["public.fill_in_callsling_numbers_and_companies()"],
    );
    if (can.signed_in || can.anon) fail("a browser role can run the fill-in");
  } catch (error) {
    fail(`the fill-in's grants couldn't be read: ${messageOf(error)}`);
  }
  const staffOnly = /^\(*\s*(select\s+)?(public\.)?is_staff\(\)(\s+as\s+is_staff)?\s*\)*$/i;
  const restrictive = await select(
    z.object({ tablename: z.string(), qual: maybeText, with_check: maybeText }),
    `select tablename, qual, with_check from pg_policies
     where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'ALL'
       and (roles @> '{authenticated}' or roles @> '{public}')`,
  );
  const guarded = new Set(
    restrictive
      .filter((p) => staffOnly.test(p.qual ?? "") && staffOnly.test(p.with_check ?? ""))
      .map((p) => p.tablename),
  );
  for (const { name } of tables)
    if (!guarded.has(name))
      fail(
        `public.${name} lets any signed-in account through: it has no restrictive is_staff() policy`,
      );

  const definers = await select(
    z.object({ signature: z.string() }),
    `select p.oid::regprocedure::text as signature from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')`,
  );
  for (const { signature } of definers) {
    const name = signature.replace(/^public\./, "").replace(/\s/g, "");
    if (name !== "is_staff()" && !(name in STAFF_FUNCTIONS))
      fail(
        `public.${name} runs as its owner and the browser may call it, but isn't checked for staff`,
      );
  }

  const OUTSIDER = "00000000-0000-4000-8000-00000000000f";
  await db.exec(
    `insert into auth.users (id, email) values ('${OUTSIDER}', 'stranger@example.com')`,
  );
  const outsiderUser = { sub: OUTSIDER, email: "stranger@example.com" };
  const outsiderClaims = JSON.stringify(outsiderUser);
  const signedInNotStaff = (sql: string, params?: unknown[]) =>
    signedInAs(outsiderUser, sql, params);
  // Rolled back, role and claims included, so a write that got through changes nothing the later
  // checks see.
  const tried = async (sql: string) => {
    await db.exec(`begin; set local role authenticated;
      select set_config('request.jwt.claims', '${outsiderClaims}', true);`);
    try {
      return { result: await db.query(sql) };
    } catch (error) {
      return { error };
    } finally {
      await db.exec("rollback");
    }
  };
  try {
    const staff = z.object({ staff: z.boolean() });
    const answer = firstOf(staff, await signedInNotStaff(`select public.is_staff() as staff`));
    if (answer.staff) fail("is_staff() says an account not on the staff list is staff");
    const staffAnswer = firstOf(staff, await signedIn(`select public.is_staff() as staff`));
    if (!staffAnswer.staff) fail("is_staff() says a staff member isn't staff");
  } catch (error) {
    fail(`is_staff() couldn't be asked: ${messageOf(error)}`);
  }
  const relations = await select(
    z.object({ name: z.string() }),
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')`,
  );
  for (const { name } of relations) {
    const has = async (privilege: string) =>
      (
        await selectFirst(
          allowed,
          `select has_table_privilege('authenticated', $1, $2) as allowed`,
          [`public.${name}`, privilege],
        )
      ).allowed;
    const held = (await selectFirst(count, `select count(*)::int as n from public.${name}`)).n;
    if (await has("SELECT")) {
      const read = await tried(`select count(*)::int as n from public.${name}`);
      const readRows = read.result === undefined ? 0 : firstOf(count, read.result).n;
      if (readRows > 0)
        fail(
          `an account not on the staff list reads ${String(readRows)} of public.${name}'s ${String(held)} rows`,
        );
    }
    if (await has("DELETE")) {
      const removed = await tried(`delete from public.${name}`);
      if ((removed.result?.affectedRows ?? 0) > 0)
        fail(`an account not on the staff list removes rows of public.${name}`);
    }
    const column = (
      await select(
        z.object({ column_name: z.string() }),
        `select column_name from information_schema.column_privileges
         where table_schema = 'public' and table_name = $1 and grantee = 'authenticated'
           and privilege_type = 'UPDATE' limit 1`,
        [name],
      )
    )[0]?.column_name;
    if (column !== undefined) {
      const changed = await tried(`update public.${name} set "${column}" = "${column}"`);
      if ((changed.result?.affectedRows ?? 0) > 0)
        fail(`an account not on the staff list changes rows of public.${name}`);
    }
  }
  for (const [name, sql] of Object.entries(STAFF_FUNCTIONS)) {
    const attempt = await tried(sql);
    const refusal = "error" in attempt ? messageOf(attempt.error) : undefined;
    if (refusal === undefined) fail(`an account not on the staff list can call public.${name}`);
    else if (!refusal.includes("Only Royal Bully staff"))
      fail(
        `public.${name} refused an account not on the staff list for another reason: ${refusal}`,
      );
  }

  try {
    const OTHER = "00000000-0000-4000-8000-0000000005b0";
    await db.exec(`insert into auth.users (id, email) values ('${OTHER}', 'Other@Example.com')`);
    const add = (email: string) =>
      select(
        z.object({ staff_user: z.string(), added: z.boolean(), confirmed: z.boolean() }),
        `select * from public.add_staff($1, 'stefan@example.com')`,
        [email],
      );
    const first = await add("  other@example.com ");
    if (
      JSON.stringify(first) !==
      JSON.stringify([{ staff_user: OTHER, added: true, confirmed: false }])
    )
      fail(`add_staff() by a differently cased email answered ${JSON.stringify(first)}`);
    const again = await add("other@example.com");
    if (again[0]?.added !== false) fail("add_staff() added someone already on the list again");
    if (again[0]?.confirmed !== false)
      fail("add_staff() says an account whose invite was never accepted is confirmed");
    await db.exec(`update auth.users set email_confirmed_at = now() where id = '${OTHER}'`);
    const accepted = await add("other@example.com");
    if (accepted[0]?.confirmed !== true)
      fail("add_staff() says an account that accepted its invite is unconfirmed");
    const nobody = await add("nobody@example.com");
    if (nobody.length > 0) fail("add_staff() added an email no account has");
    const added = await select(
      z.object({ email: z.string(), added_by: maybeText }),
      `select email, added_by from public.staff where user_id = $1`,
      [OTHER],
    );
    if (added[0]?.email !== "Other@Example.com" || added[0].added_by !== "stefan@example.com")
      fail(`add_staff() kept ${JSON.stringify(added[0])}`);

    const can = await selectFirst(
      z.object({
        signed_in: z.boolean(),
        anon: z.boolean(),
        inserts: z.boolean(),
        updates: z.boolean(),
      }),
      `select has_function_privilege('authenticated', 'public.add_staff(text, text)', 'execute') as signed_in,
              has_function_privilege('anon', 'public.add_staff(text, text)', 'execute') as anon,
              has_table_privilege('authenticated', 'public.staff', 'INSERT') as inserts,
              has_table_privilege('authenticated', 'public.staff', 'UPDATE') as updates`,
    );
    if (can.signed_in || can.anon) fail("a browser role can run add_staff()");
    if (can.inserts || can.updates) fail("a signed-in user can add to or change the staff list");

    const listed = firstOf(count, await signedIn(`select count(*)::int as n from public.staff`));
    if (listed.n !== 2) fail(`a staff member reads ${String(listed.n)} of the 2 staff`);
    const outsider = await tried(`delete from public.staff where user_id = '${STAFF_USER}'`);
    if ((outsider.result?.affectedRows ?? 0) > 0)
      fail("an account not on the staff list removed a staff member");
    const removeSelf = await signedIn(`delete from public.staff where user_id = '${STAFF_USER}'`);
    if ((removeSelf.affectedRows ?? 0) > 0)
      fail("a staff member removed themselves from the staff list");
    const removeOther = await signedIn(`delete from public.staff where user_id = '${OTHER}'`);
    if (removeOther.affectedRows !== 1) fail("a staff member couldn't remove another");
    const after = await signedInAs(
      { sub: OTHER, email: "other@example.com" },
      `select public.is_staff() as staff, (select count(*)::int from public.clients) as clients`,
    );
    const afterRow = firstOf(z.object({ staff: z.boolean(), clients: z.number() }), after);
    if (afterRow.staff || afterRow.clients > 0)
      fail("a removed staff member still reads the Clients");
  } catch (error) {
    fail(`the staff list's checks failed: ${messageOf(error)}`);
  }
}

if (failures.length > 0) {
  console.error(
    `check-migrations: ${String(failures.length)} problem(s)\n- ${failures.join("\n- ")}`,
  );
  process.exit(1);
}
console.log("check-migrations: every migration applies, and every rule holds.");
