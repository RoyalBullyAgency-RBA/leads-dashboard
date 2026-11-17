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
// - the Global settings, the API rows and the webhook deliveries are read-only from the browser:
//   `authenticated` may read them and is granted no write (#52, #56, #68, #84). The Global row is
//   written by Claude's data step only, API rows and deliveries by the edge functions;
// - a signed-in user adds, changes and removes a Client's Own email and Own phone (#108), and its
//   Facade emails (#114), and sets nothing else among its contacts: where a Facade email forwards
//   stays the server read's;
// - a Facade email is on one of its Client's Facade domains: one on any other domain is refused,
//   added or changed, whoever writes it; the migration made the Facade domains the server-read
//   addresses use, and where a Facade email is shown is logged as a Facade phone's is (#114);
// - every change to a Client's config is logged in its History with who and when, a server read
//   once per Client and run, and a later read's rows also as added; a contact moved to another
//   Client or kind is removed from one and added to the other; nobody changes or removes an entry,
//   whoever asks; the browser only reads the log (#108);
// - every kind of write outside the app to every logged column is logged as it happened: a row
//   arriving at a Client with each value it has, one leaving with its forwarding, a change within
//   one Client field by field; a truncate of a logged table, and a Client's removal or new id, are
//   refused (#108);
// - a Client's domains are in its History the same way, each kind of write outside the app and
//   signed in; a domain name is one Client's, and one another Client has is refused naming that
//   Client; the browser doesn't move a domain to another Client (#111);
// - where a Facade phone is shown is in its Client's History the same way, each kind of write
//   outside the app and signed in, a Client-site domain's removal included; the Source labels typed
//   before become where their numbers are shown, and the browser no longer writes the numbers
//   (#112);
// - the CallSling connection row isn't readable at all (#84), and since Health took over its
//   checks it holds only the last refused delivery, with no status function over it (#101);
// - `authenticated` may TRUNCATE no public table, since row-level security doesn't cover it, and
//   may DELETE none but a Client's contacts, its domains, and where a Facade phone or Facade email
//   is shown (#84, #108, #111, #112, #114);
// - the Global settings hold one row at most (#56), and a contact read from our servers is
//   confirmed (#122);
// - the sync's state is read-only from the browser, and its tickets aren't readable at all; a
//   ticket is good once (#69);
// - a tracking number or company the sync reads that the app lacks is added, and one the app has
//   keeps what it has, its Client above all (#69);
// - a call whose API row names a recording is queued for download once, the row is stored
//   whatever it says, and a queued recording goes to one download run at a time (#71). The
//   recordings queue is read-only from the browser. A recording marked gone at CallSling is never
//   handed out again, and Health's recordings row is rated from the queue and from the step's
//   tries, logged as each try ends (#99); no browser reads that log. Health's "Check now" may be
//   handed a recording still waiting out its retry delay, never a held or gone one (#100).
// - Health and its change log are read-only from the browser; a change of a row's status is logged
//   once, the same status again adds nothing, and a logged change is never altered; "failing
//   since" is kept while a row stays failed; the database's own check rates the sync, webhook and
//   refused-deliveries rows as spec #95 says (#96), and a failed sync run is "not reached" only when
//   the chain's failure was recorded by that run or since (#98).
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
  -- As Supabase defines it: the signed-in user's claims, none outside a request.
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`);

// The Global settings (#56), and CallSling's API rows (#68). The sync's state (#69) and the webhook
// deliveries (#84) are written by the edge functions alone, and a config change's History entry by
// the database's trigger alone (#108).
const READ_ONLY = [
  "global_settings",
  "config_changes",
  "callsling_api_rows",
  "callsling_sync",
  "callsling_deliveries",
  "callsling_recordings",
  "health",
  "health_changes",
  // Its Source is where it is shown since #112; the sync and the deliveries' trigger add its rows.
  "callsling_numbers",
];
// The browser removes rows from these alone, as their policies allow: an Own email or Own phone
// (#108) or a Facade email (#114), a Client's domain (#111), and where a Facade phone or Facade
// email is shown (#112, #114).
const DELETABLE = ["client_contacts", "client_domains", "where_shown"];
// No browser reads these.
const HIDDEN = ["callsling_sync_tickets", "callsling_connection", "callsling_recording_tries"];

// Rows a migration finds already there, put in just before it runs, as they were live (#99: the
// recordings CallSling no longer has, marked gone by the migration itself). Each is checked below.
const BEFORE = {
  // Facade emails the server read found (#122): two on a domain no Client has yet, one on the
  // Client's own Client site, one on another Client's site. The migration makes the Facade
  // domains they use (#114).
  "_facade_emails.sql": `
    insert into public.clients (id, name) values
      ('00000000-0000-0000-0000-00000000114a', 'Facade read A'),
      ('00000000-0000-0000-0000-00000000114b', 'Facade read B');
    insert into public.client_domains (client_id, name, role) values
      ('00000000-0000-0000-0000-00000000114a', 'readsite.example', 'client_site'),
      ('00000000-0000-0000-0000-00000000114b', 'readother.example', 'client_site');
    insert into public.client_contacts
      (client_id, kind, value, forwards_to, status, origin, origin_date)
    values
      ('00000000-0000-0000-0000-00000000114a', 'facade_email', 'info@readcow.example',
       '{owner@gmail.example}', 'confirmed', 'server read', '2026-10-29'),
      ('00000000-0000-0000-0000-00000000114a', 'facade_email', 'lsa@ReadCow.example', '{}',
       'confirmed', 'server read', '2026-10-29'),
      ('00000000-0000-0000-0000-00000000114a', 'facade_email', 'jobs@readsite.example', '{}',
       'confirmed', 'server read', '2026-10-29'),
      ('00000000-0000-0000-0000-00000000114a', 'facade_email', 'x@readother.example', '{}',
       'confirmed', 'server read', '2026-10-29')`,
  // Source labels typed on the CallSling page (#32), one on a number Drainiacz has, one on a
  // number of no company; they become where those numbers are shown (#112).
  "_where_shown.sql": `
    insert into public.callsling_numbers (tracking_number_id, phone_number, company_id, source)
    values ('980001', '+15550198001', '43639', 'Google Organic'),
      ('980002', '+15550198002', null, 'AI Agent - FB')`,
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
};

for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  try {
    for (const [suffix, sql] of Object.entries(BEFORE))
      if (file.endsWith(suffix)) await db.exec(sql);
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
      if (privilege === "DELETE" && DELETABLE.includes(name)) continue;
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

  const connection = await db.query(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'callsling_connection' order by column_name`,
  );
  const columns = connection.rows.map((c) => c.column_name).join(", ");
  if (columns !== "id, last_refused_at, last_refused_reason")
    fail(`public.callsling_connection has ${columns}, not just the last refused delivery`);
  const statusFunction = await db.query(
    `select to_regprocedure('public.callsling_connection_status()') is not null as found`,
  );
  if (statusFunction.rows[0].found) fail("public.callsling_connection_status() still exists");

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

  // A call the API names a recording for waits in the recordings queue once, whatever else its row
  // says; a call with no recording doesn't (#71). A queued recording is handed to one download run
  // at a time, and one that failed isn't handed out again until its wait is over.
  const callRow = (id, payload) => ({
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
    const stored = (
      await db.query(`select public.store_callsling_api_rows($1::jsonb) as stored`, [
        JSON.stringify(recordingCalls),
      ])
    ).rows[0].stored;
    if (stored !== recordingCalls.length)
      fail(`a call naming a recording wasn't stored: ${stored} of ${recordingCalls.length}`);
    const queue = await db.query(
      `select call_id, recording_url from public.callsling_recordings
       where call_id like '88000%' order by call_id`,
    );
    const got = JSON.stringify(queue.rows.map((r) => [r.call_id, r.recording_url]));
    const want = JSON.stringify([["880001", "https://callsling.com/recording-880001"]]);
    if (got !== want) fail(`the recordings queue holds ${got}, not ${want}`);

    const claim = async () =>
      (await db.query(`select * from public.claim_callsling_recording(300)`)).rows.map(
        (r) => r.call_id,
      );
    const first = await claim();
    if (!first.includes("880001")) fail(`a queued recording wasn't handed out: ${first}`);
    if ((await claim()).includes("880001")) fail("a recording was handed to two runs at once");
    await db.query(
      `update public.callsling_recordings set claimed_until = null, last_error = 'HTTP 404'
       where call_id = '880001'`,
    );
    if ((await claim()).includes("880001"))
      fail("a recording that just failed was handed out again at once");
    // Health's "Check now" tries one waiting recording whatever its retry delay (Sol's review 1 of
    // #120), still one run at a time.
    const claimNow = async () =>
      (await db.query(`select * from public.claim_callsling_recording(300, true)`)).rows.map(
        (r) => r.call_id,
      );
    // Recordings never tried come first; take every one.
    const handedNow = [];
    for (let got = await claimNow(); got.length; got = await claimNow()) handedNow.push(...got);
    if (!handedNow.includes("880001"))
      fail(`"Check now" wasn't handed a recording waiting out its retry delay`);
    if ((await claimNow()).includes("880001"))
      fail(`"Check now" was handed a recording another run holds`);
  } catch (error) {
    fail(`the recordings queue failed: ${error.message}`);
  }

  // Health keeps each row's latest result, and logs a change of status once (#96).
  try {
    const record = (results) =>
      db.query(`select public.record_health($1::jsonb)`, [JSON.stringify(results)]);
    const row = async (key) =>
      (
        await db.query(
          `select status, failing_since, message from public.health
           where system = 'made-up' and key = $1`,
          [key],
        )
      ).rows[0];
    const changes = async (key) =>
      (
        await db.query(
          `select from_status, to_status from public.health_changes
           where system = 'made-up' and key = $1 order by id`,
          [key],
        )
      ).rows.map((c) => `${c.from_status ?? "-"}>${c.to_status}`);
    const result = (key, status, message = status) => ({ system: "made-up", key, status, message });

    await record([result("a", "ok")]);
    await record([result("a", "ok", "still ok")]);
    if ((await row("a"))?.message !== "still ok")
      fail("record_health didn't keep the latest result");
    await record([result("a", "failed", "down")]);
    const since = (await row("a")).failing_since;
    if (!since) fail("a failed row has no failing-since time");
    await db.query(`update public.health set failing_since = '2026-10-01T00:00:00Z'
                    where system = 'made-up' and key = 'a'`);
    await record([result("a", "failed", "still down")]);
    if ((await row("a")).failing_since?.toISOString() !== "2026-10-01T00:00:00.000Z")
      fail("a row that stayed failed lost its failing-since time");
    await record([result("a", "not-reached"), result("b", "info")]);
    if ((await row("a")).failing_since !== null)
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
    fail(`Health's results failed: ${error.message}`);
  }

  // The database's own check of the sync, the webhook and refused deliveries (#96, spec #95).
  try {
    const check = async () => {
      await db.query(`select public.check_callsling_health()`);
      const { rows } = await db.query(
        `select key, status, message from public.health where system = 'callsling'`,
      );
      return Object.fromEntries(rows.map((r) => [r.key, r]));
    };
    const lastRun = (minutesAgo, outcome, message = "Read 4 pages: 7 rows, 1 new or changed.") =>
      db.query(
        `update public.callsling_sync
           set last_run_started_at = now() - make_interval(mins => $1) - interval '40 seconds',
               last_run_ended_at = now() - make_interval(mins => $1),
               last_run_outcome = $2, last_run_message = $3
         where id`,
        [minutesAgo, outcome, message],
      );
    const expectRow = (rows, key, status, text, when) => {
      const found = rows[key];
      if (found?.status !== status || !found.message?.includes(text))
        fail(
          `Health's ${key} row ${when} is ${JSON.stringify(found)}, not ${status} with "${text}"`,
        );
    };

    // Nothing has run or arrived yet; the migration check's deliveries above don't count here.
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

    // A run that failed because the chain did is shown by the chain's row, not twice.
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
    // An allowlist failure recorded before the run started didn't cause it (#98).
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
    fail(`Health's database check failed: ${error.message}`);
  }

  // A gone recording isn't handed out again, and Health's recordings row follows the queue (#99).
  try {
    const recordingsRow = async () => {
      await db.query(`select public.record_callsling_recordings_health()`);
      return (
        await db.query(
          `select status, message from public.health where system = 'callsling' and key = 'recordings'`,
        )
      ).rows[0];
    };
    const expectRecordings = async (status, text, when) => {
      const row = await recordingsRow();
      if (row?.status !== status || !row.message.includes(text))
        fail(
          `Health's recordings row ${when} is ${JSON.stringify(row)}, not ${status} with "${text}"`,
        );
    };
    // The migration marked gone only the recording that had failed 3 tries or more with a 404, and
    // was queued a day or more before (BEFORE, above).
    const backfilled = (
      await db.query(
        `select call_id from public.callsling_recordings
         where call_id like '96000%' and gone_at is not null order by call_id`,
      )
    ).rows.map((r) => r.call_id);
    if (JSON.stringify(backfilled) !== JSON.stringify(["960001"]))
      fail(`the migration marked gone ${JSON.stringify(backfilled)}, not ["960001"]`);

    // Each try as the download step makes it: claimed, then kept or failed (callsling-recordings).
    await db.query(`delete from public.callsling_recordings`);
    const queue = (...ids) =>
      Promise.all(
        ids.map((id) =>
          db.query(
            `insert into public.callsling_recordings (call_id, recording_url)
             values ($1, 'https://callsling.com/recording-' || $1)`,
            [id],
          ),
        ),
      );
    const tryOnce = async (id, outcome) => {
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
            outcome.gone ? new Date().toISOString() : null,
          ],
        );
    };
    const broken = { error: "Couldn't keep it in the app's storage: full" };
    const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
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
    // A kept copy ends the run of failures.
    await queue("970007");
    await tryOnce("970007", "kept");
    await expectRecordings("ok", "3 waiting", "after a kept copy");

    // Sol's review 2 of #106: C kept, A failed, A failed again, B failed is 3 failed tries in a row.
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

    // Sol's review 1 of #106: one recording failing its own 3 tries, with kept copies in between.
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

    // 404s in their day of grace are amber when they are the only failures, and neither count as
    // failed tries nor end a run of them.
    await queue("970020", "970021", "970022", "970023");
    await tryOnce("970020", notFound());
    await tryOnce("970021", notFound());
    await expectRecordings("warn", "2 answered 404", "with only 404s in their day of grace");
    // Sol's review 4 of #106: an ordinary failure beside them, fewer than 3, is OK, not amber.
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

    // A 404's day of grace ends after a day, even before it is marked gone (Sol's review 1 of #106).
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

    // Sol's review 3 of #106: a recording that failed 3 times, then became gone, leaves nothing
    // failing behind it.
    await db.query(`delete from public.callsling_recordings where call_id like '97%'`);
    await queue("970040");
    for (let i = 0; i < 3; i++) await tryOnce("970040", broken);
    await expectRecordings("failed", "The last 3 tries failed", "after 3 failed tries");
    await tryOnce("970040", notFound(hoursAgo(30), true));
    await expectRecordings("ok", "0 kept, 0 waiting, 1 gone at CallSling.", "once it is gone");
    // ...while another recording's failures still count.
    await queue("970041", "970042");
    await tryOnce("970041", broken);
    await tryOnce("970041", broken);
    await tryOnce("970042", broken);
    await expectRecordings("failed", "The last 3 tries failed", "with others failing after it");

    // Sol's review 3 of #106: 404s in their day of grace don't count towards a recording's 3.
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
    const handed = (await db.query(`select * from public.claim_callsling_recording(300)`)).rows;
    if (handed.some((r) => r.call_id === "970009")) fail("a gone recording was handed out again");
    const handedToCheck = (
      await db.query(`select * from public.claim_callsling_recording(300, true)`)
    ).rows;
    if (handedToCheck.some((r) => r.call_id === "970009"))
      fail(`a gone recording was handed to "Check now"`);
  } catch (error) {
    fail(`gone recordings or Health's recordings row failed: ${error.message}`);
  }

  // A contact read from our servers is what the server does today, so it is confirmed (#122).
  try {
    await db.query(`insert into public.clients (id, name)
      values ('00000000-0000-0000-0000-000000000122', 'Server read check')`);
    // A Facade email is on one of its Client's Facade domains (#114).
    await db.query(`insert into public.client_domains (client_id, name, role)
      values ('00000000-0000-0000-0000-000000000122', 'cow.example', 'facade_domain')`);
    await db.query(`insert into public.client_contacts (client_id, kind, value, status, origin, origin_date)
      values ('00000000-0000-0000-0000-000000000122', 'facade_email', 'info@cow.example',
          'confirmed', 'server read', '2026-10-29'),
        ('00000000-0000-0000-0000-000000000122', 'facade_email', 'lsa@cow.example',
          'confirmed', 'server read', '2026-10-29')`);
  } catch (error) {
    fail(`public.client_contacts refused a server-read contact: ${error.message}`);
  }
  try {
    await db.query(`insert into public.client_contacts (client_id, kind, value, status, origin, origin_date)
      values ('00000000-0000-0000-0000-000000000122', 'facade_email', 'sales@cow.example',
        'unconfirmed', 'server read', '2026-10-29')`);
    fail("public.client_contacts took an unconfirmed server-read contact");
  } catch {
    // refused, as it should be
  }

  // "Global" is one set of settings, so a second row is refused, whatever its id.
  const globalRow = (id) =>
    `insert into public.global_settings (id, origin, origin_date)
     values (${id}, 'server read', '2026-10-29')`;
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

  // A Client's History (#108). The server read above, two addresses in one run, starts it with one
  // entry; each Own email or Own phone a signed-in user adds, changes or removes adds one, with who
  // and when.
  const client = "00000000-0000-0000-0000-000000000122";
  const history = async () =>
    (
      await db.query(
        `select change, field, before, after, changed_by from public.config_changes
         where client_id = $1 and table_name = 'client_contacts' order by id`,
        [client],
      )
    ).rows.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | "));
  const signedIn = async (sql, params) => {
    await db.exec(`set role authenticated;
      select set_config('request.jwt.claims', '{"email": "stefan@example.com"}', false);`);
    try {
      return await db.query(sql, params);
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
    }
  };
  const refusedFromBrowser = async (sql, what) => {
    try {
      const { affectedRows } = await signedIn(sql);
      if (affectedRows) fail(`a signed-in user could ${what}`);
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
    const id = added.rows[0].id;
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
    const renamed = await db.query(
      `select before, after, changed_by from public.config_changes
       where client_id = $1 and table_name = 'clients' and change = 'changed' and field = 'name'`,
      [client],
    );
    if (
      renamed.rows.length !== 1 ||
      renamed.rows[0].after !== "Server read check, renamed" ||
      renamed.rows[0].changed_by !== "stefan@example.com"
    )
      fail(`renaming a Client was logged as ${JSON.stringify(renamed.rows)}`);
  } catch (error) {
    fail(`changing an Own email or Own phone failed: ${error.message}`);
  }

  // A change outside the app to a row the server read is logged too, with no one named.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await db.query(
      `update public.client_contacts set forwards_to = '{boss@cow.example}'
       where client_id = $1 and value = 'lsa@cow.example'`,
      [client],
    );
    await db.query(
      `delete from public.client_contacts where client_id = $1 and value = 'info@cow.example'`,
      [client],
    );
    const logged = await db.query(
      `select change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.rows.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | ")),
    );
    const want = JSON.stringify([
      "changed | forwards_to | lsa@cow.example → nowhere | lsa@cow.example → boss@cow.example | ",
      "removed | facade_email | info@cow.example |  | ",
    ]);
    if (got !== want) fail(`changing the server read's rows was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`changing the server read's rows failed: ${error.message}`);
  }

  // A contact moved to another Client or kind outside the app is removed from the one and added to
  // the other, and a change of its status is logged too, all with no one named.
  try {
    const other = "00000000-0000-0000-0000-000000000108";
    await db.query(`insert into public.clients (id, name) values ($1, 'Move check')`, [other]);
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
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
    // Moved and its status changed in one update: both are logged.
    await db.query(
      `update public.client_contacts set kind = 'own_phone', value = '(214) 555-0199',
         status = 'confirmed'
       where client_id = $1 and value = 'office@cow.example'`,
      [client],
    );
    const logged = await db.query(
      `select client_id, change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.rows.map((e) =>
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
    fail(`moving a contact or changing its status failed: ${error.message}`);
  }

  // A CallSling company moved to another Client is logged for both (#30): Drainiacz's company.
  try {
    const drainiacz = (
      await db.query(`select client_id from public.callsling_companies where company_id = '43639'`)
    ).rows[0].client_id;
    await signedIn(
      `update public.callsling_companies set client_id = $1 where company_id = '43639'`,
      [client],
    );
    const links = await db.query(
      `select client_id, change, before, after, changed_by from public.config_changes
       where table_name = 'callsling_companies' and row_id = '43639' order by id`,
    );
    const got = JSON.stringify(
      links.rows.map((e) =>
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
    fail(`moving a CallSling company failed: ${error.message}`);
  }

  const facadeEmailColumn = await db.query(
    `select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'clients' and column_name = 'facade_email'`,
  );
  if (facadeEmailColumn.rows.length)
    fail("public.clients still has the unused facade_email column");

  // Nothing but the trigger writes the History, and a contact can't be added as read from our
  // servers or given another kind. Facade emails are edited in the app since #114 (below).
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

  // A later read, even on the same day, adds its own entry, and its rows as added: what it brought
  // in stays in the History. Its rows add one read entry between them, as the first read's did.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await db.query(
      `insert into public.client_contacts
        (client_id, kind, value, forwards_to, status, origin, origin_date)
      values ($1, 'facade_email', 'jobs@cow.example', '{owner@cow.example}', 'confirmed',
          'server read', '2026-10-29'),
        ($1, 'facade_email', 'sales@cow.example', '{}', 'confirmed', 'server read', '2026-10-29')`,
      [client],
    );
    const logged = await db.query(
      `select change, field, before, after, changed_by from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      logged.rows.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | ")),
    );
    const want = JSON.stringify([
      "server read |  |  | 2026-10-29 | ",
      "added | facade_email |  | jobs@cow.example | ",
      "changed | forwards_to | jobs@cow.example → nowhere | jobs@cow.example → owner@cow.example | ",
      "added | facade_email |  | sales@cow.example | ",
    ]);
    if (got !== want) fail(`a later server read was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`a server read's History entry failed: ${error.message}`);
  }

  // Every kind of write to every logged column, made outside the app, as Claude's data step may
  // (#108, reviews 2 to 4). The logged tables and columns:
  // - client_contacts: value (as its kind), forwards_to and status; where the row is, its Client,
  //   kind and id; not origin, origin_date or created_at, which say where it came from;
  // - clients: name and flag; its id never changes and it is never removed;
  // - callsling_companies: client_id, the link, named by company_name and company_id, which also
  //   say where it is; not the campaign or created_at, which are CallSling's.
  // A row that arrives at a Client, added or moved from another, is logged with each of its values
  // that isn't empty; one that leaves, removed or moved away, with its forwarding and its removal.
  // Within one Client, a change is logged field by field, before and after. A truncate, which
  // fires no row trigger, is refused. Each case makes its rows, then makes one write and compares
  // what it logged; the rows' Clients are A and B.
  const A = "00000000-0000-0000-0000-00000000a108";
  const B = "00000000-0000-0000-0000-00000000b108";
  const K = "00000000-0000-0000-0000-00000000c108";
  const L = "00000000-0000-0000-0000-00000000d108";
  const named = { [A]: "A", [B]: "B", [K]: "K", [L]: "L" };
  const contact = (value, { kind = "facade_email", forwards = "{}", status = "confirmed" } = {}) =>
    `insert into public.client_contacts (client_id, kind, value, forwards_to, status)
     values ('${A}', '${kind}', '${value}', '${forwards}', '${status}')`;
  const company = (id, client) =>
    `insert into public.callsling_companies (company_id, company_name, client_id)
     values ('${id}', 'H${id}', ${client ? `'${client}'` : "null"})`;
  const writes = [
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
  ];
  try {
    await db.query(
      `insert into public.clients (id, name) values ($1, 'History A'), ($2, 'History B')`,
      [A, B],
    );
    // The Facade emails below are on A's Facade domain (#114). Moved to B outside the app, one
    // keeps its address: the database checks an address as it is added or changed.
    await db.query(
      `insert into public.client_domains (client_id, name, role) values ($1, 'a.example', 'facade_domain')`,
      [A],
    );
  } catch (error) {
    fail(`adding the History check's Clients failed: ${error.message}`);
  }
  for (const [what, setup, write, want] of writes) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
      await db.query(write);
      const { rows } = await db.query(
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      );
      const got = JSON.stringify(
        rows.map((e) =>
          [named[e.client_id] ?? e.client_id, e.change, e.field, e.before, e.after].join(" | "),
        ),
      );
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${error.message}`);
    }
  }
  // Each refused, so nothing goes unlogged. SVI Insurance Group, seeded with no contacts, links or
  // History, is the Client nothing else would stop.
  for (const [what, write] of [
    ["a Client removed", `delete from public.clients where name = 'SVI Insurance Group'`],
    [
      "a Client given a new id",
      `update public.clients set id = gen_random_uuid() where name = 'SVI Insurance Group'`,
    ],
    ["the Clients truncated", "truncate public.clients"],
    ["the contacts truncated", "truncate public.client_contacts"],
    ["the CallSling companies truncated", "truncate public.callsling_companies"],
  ]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused, and goes unlogged`);
    } catch {
      // refused, as it should be
    }
  }

  // A Client's domains (#111), in its History like the rest of its config: every kind of write,
  // outside the app and signed in. A domain arriving at a Client, added or moved from another, is
  // logged with each of its values in one entry, and one leaving with each of its values in its
  // removal; within one Client, each field is logged before and after, under the domain's name.
  const domain = (name, more = {}) => {
    const row = { client_id: A, role: "client_site", ...more };
    const columns = ["name", ...Object.keys(row)];
    const values = [name, ...Object.values(row)].map((v) => (v === null ? "null" : `'${v}'`));
    return `insert into public.client_domains (${columns.join(", ")}) values (${values.join(", ")})`;
  };
  const unknown = "owner: none yet; DNS: none yet; mail: none yet";
  const domainWrites = [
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
      const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
      await db.query(write);
      const { rows } = await db.query(
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      );
      const got = JSON.stringify(
        rows.map((e) =>
          [named[e.client_id] ?? e.client_id, e.change, e.field, e.before, e.after].join(" | "),
        ),
      );
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${error.message}`);
    }
  }

  // Signed in, a domain is added, changed and removed, each logged with who; its Client and when
  // it was added aren't the browser's to write.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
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
    const { rows } = await db.query(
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
    fail(`adding, changing or removing a domain signed in failed: ${error.message}`);
  }
  try {
    await db.query(domain("browser.example"));
  } catch (error) {
    fail(`adding a domain outside the app failed: ${error.message}`);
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

  // A domain is one Client's (#102, story 43): a name another Client has is refused naming it,
  // whoever writes it. A name is kept lowercase, and another company is always named.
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
    ["the domains truncated", "truncate public.client_domains", null],
  ]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch (error) {
      if (says && error.message !== says)
        fail(`${what} was refused saying "${error.message}", not "${says}"`);
    }
  }

  // Where a Facade phone is shown (#112), in its Client's History: each kind of write, outside the
  // app and signed in. A number's Client is its company's; an entry for a number no Client has is
  // nobody's config and isn't logged. An entry arriving at a number, added or moved from another,
  // is logged with its place; one leaving with its place in its removal; a change of place before
  // and after. A Client-site domain removed first clears it from each entry, logged with its name.
  const wsSetup = [
    `insert into public.callsling_companies (company_id, company_name, client_id) values
       ('920001', 'WS A', '${A}'), ('920002', 'WS B', '${B}'), ('920003', 'WS none', null)`,
    `insert into public.callsling_numbers (tracking_number_id, phone_number, company_id) values
       ('n1', '+15550109001', '920001'), ('n2', '+15550109002', '920001'),
       ('n3', '+15550109003', '920002'), ('n4', '+15550109004', '920003')`,
    domain("ws-a.example"),
    domain("ws-b.example", { client_id: B }),
  ];
  for (const sql of wsSetup)
    try {
      await db.query(sql);
    } catch (error) {
      fail(`setting up the where-shown checks failed: ${error.message}`);
    }
  const site = (name) => `(select id from public.client_domains where name = '${name}')`;
  const entry = (number, kind, { domainName = null, note = null } = {}) =>
    `insert into public.where_shown (tracking_number_id, kind, domain_id, note)
     values ('${number}', '${kind}', ${domainName ? site(domainName) : "null"},
       ${note ? `'${note}'` : "null"})`;
  const shownWrites = [
    [
      "a number shown on the Client's site",
      [],
      entry("n1", "client_site", { domainName: "ws-a.example" }),
      ["A | added | where_shown |  | +15550109001 (Client site ws-a.example)"],
    ],
    [
      "a number shown on its Google Business Profile, with a note",
      [],
      entry("n2", "google_business_profile", { note: "Main listing" }),
      ["A | added | where_shown |  | +15550109002 (Google Business Profile: Main listing)"],
    ],
    [
      "a number shown somewhere else, named",
      [],
      entry("n3", "other", { note: "Van wrap" }),
      ["B | added | where_shown |  | +15550109003 (Van wrap)"],
    ],
    ["a number no Client has shown somewhere", [], entry("n4", "ad"), []],
    [
      "where a number is shown changed to another kind",
      [entry("n2", "ad")],
      `update public.where_shown set kind = 'social_media' where tracking_number_id = 'n2' and kind = 'ad'`,
      ["A | changed | where_shown | +15550109002 (Ad) | +15550109002 (Social media)"],
    ],
    [
      "a Client site's domain and note set",
      [entry("n2", "client_site")],
      `update public.where_shown set domain_id = ${site("ws-b.example")}, note = 'footer'
       where tracking_number_id = 'n2' and kind = 'client_site'`,
      [
        "A | changed | where_shown | +15550109002 (Client site) | +15550109002 (Client site ws-b.example: footer)",
      ],
    ],
    [
      "an entry moved to a number of another Client",
      [entry("n1", "social_media")],
      `update public.where_shown set tracking_number_id = 'n3'
       where tracking_number_id = 'n1' and kind = 'social_media'`,
      [
        "A | removed | where_shown | +15550109001 (Social media) | ",
        "B | added | where_shown |  | +15550109003 (Social media)",
      ],
    ],
    [
      "an entry moved to a number no Client has",
      [entry("n1", "other", { note: "Flyer" })],
      `update public.where_shown set tracking_number_id = 'n4' where note = 'Flyer'`,
      ["A | removed | where_shown | +15550109001 (Flyer) | "],
    ],
    [
      "an entry given a new id",
      [entry("n1", "other", { note: "Radio" })],
      `update public.where_shown set id = gen_random_uuid() where note = 'Radio'`,
      [
        "A | removed | where_shown | +15550109001 (Radio) | ",
        "A | added | where_shown |  | +15550109001 (Radio)",
      ],
    ],
    [
      "when an entry was added changed",
      [entry("n1", "other", { note: "Mailer" })],
      `update public.where_shown set created_at = now() - interval '1 day' where note = 'Mailer'`,
      [],
    ],
    [
      "an entry written again as it was",
      [],
      `update public.where_shown set kind = kind, domain_id = domain_id, note = note
       where tracking_number_id = 'n1'`,
      [],
    ],
    [
      "an entry removed",
      [entry("n1", "other", { note: "Billboard" })],
      `delete from public.where_shown where note = 'Billboard'`,
      ["A | removed | where_shown | +15550109001 (Billboard) | "],
    ],
    [
      "a Client site's domain removed",
      [domain("ws-gone.example"), entry("n2", "client_site", { domainName: "ws-gone.example" })],
      `delete from public.client_domains where name = 'ws-gone.example'`,
      [
        "A | changed | where_shown | +15550109002 (Client site ws-gone.example) | +15550109002 (Client site)",
        `A | removed | domain | ws-gone.example (Client site; ${unknown}) | `,
      ],
    ],
  ];
  for (const [what, setup, write, want] of shownWrites) {
    try {
      for (const sql of setup) await db.query(sql);
      const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
      await db.query(write);
      const { rows } = await db.query(
        `select client_id, change, field, before, after, changed_by from public.config_changes
         where id > $1 order by id`,
        [since],
      );
      const got = JSON.stringify(
        rows.map((e) =>
          [named[e.client_id] ?? e.client_id, e.change, e.field, e.before, e.after].join(" | "),
        ),
      );
      if (got !== JSON.stringify(want))
        fail(`${what} was logged as ${got}, not ${JSON.stringify(want)}`);
      if (rows.some((e) => e.changed_by !== null)) fail(`${what} named someone, outside the app`);
    } catch (error) {
      fail(`${what} failed: ${error.message}`);
    }
  }

  // Signed in, an entry is added, changed and removed on the config page, each logged with who.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await signedIn(
      `insert into public.where_shown (tracking_number_id, kind, note)
       values ('n1', 'ad', 'Signed in')`,
    );
    await signedIn(`update public.where_shown set kind = 'social_media' where note = 'Signed in'`);
    await signedIn(`delete from public.where_shown where note = 'Signed in'`);
    const { rows } = await db.query(
      `select change, changed_by from public.config_changes
       where id > $1 and table_name = 'where_shown' order by id`,
      [since],
    );
    const got = JSON.stringify(rows.map((e) => [e.change, e.changed_by].join(" | ")));
    const want = JSON.stringify([
      "added | stefan@example.com",
      "changed | stefan@example.com",
      "removed | stefan@example.com",
    ]);
    if (got !== want) fail(`where a number is shown, signed in, was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`adding, changing or removing where a number is shown signed in failed: ${error.message}`);
  }
  await refusedFromBrowser(
    `insert into public.where_shown (tracking_number_id, kind, created_at)
     values ('n1', 'ad', now() - interval '1 year')`,
    "say when a where-shown entry was added",
  );
  for (const [what, write] of [
    [
      "a domain on a place that isn't a Client site",
      entry("n1", "ad", { domainName: "ws-a.example" }),
    ],
    ["somewhere else not named", entry("n1", "other")],
    ["an empty note", entry("n1", "ad", { note: " " })],
    ["a kind that isn't one", entry("n1", "billboard")],
    ["a number the app doesn't have", entry("n9", "ad")],
    ["where numbers are shown truncated", "truncate public.where_shown"],
  ]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch {
      // refused, as it should be
    }
  }

  // The Source labels typed on the CallSling page before (put in just before the migration, see
  // BEFORE) are where those numbers are shown now, somewhere else named as the label was, logged
  // for a number a Client has; the label column is gone.
  try {
    const moved = await db.query(
      `select tracking_number_id, kind, note from public.where_shown
       where tracking_number_id in ('980001', '980002') order by tracking_number_id`,
    );
    const got = JSON.stringify(moved.rows.map((r) => [r.tracking_number_id, r.kind, r.note]));
    const want = JSON.stringify([
      ["980001", "other", "Google Organic"],
      ["980002", "other", "AI Agent - FB"],
    ]);
    if (got !== want) fail(`the Source labels moved as ${got}, not ${want}`);
    const logged = await db.query(
      `select change, after, changed_by from public.config_changes
       where table_name = 'where_shown' and after like '+15550198%' order by id`,
    );
    const gotLog = JSON.stringify(logged.rows.map((e) => [e.change, e.after, e.changed_by]));
    const wantLog = JSON.stringify([["added", "+15550198001 (Google Organic)", null]]);
    if (gotLog !== wantLog)
      fail(`moving the Source labels was logged as ${gotLog}, not ${wantLog}`);
    const column = await db.query(
      `select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'callsling_numbers' and column_name = 'source'`,
    );
    if (column.rows.length) fail("public.callsling_numbers still has the source column");
  } catch (error) {
    fail(`moving the Source labels failed: ${error.message}`);
  }

  // A Client's Facade emails, edited in the app by Facade domain (#114). Each is on one of its
  // Client's Facade domains: one on any other domain is refused, added or changed, whoever writes
  // it. The migration made the Facade domains the server-read addresses use (see BEFORE).
  const readA = "00000000-0000-0000-0000-00000000114a";
  const readB = "00000000-0000-0000-0000-00000000114b";
  try {
    const { rows } = await db.query(
      `select client_id, name, role from public.client_domains
       where name like 'read%' order by name`,
    );
    const got = JSON.stringify(
      rows.map((d) => [
        d.client_id === readA ? "A" : d.client_id === readB ? "B" : d.client_id,
        d.name,
        d.role,
      ]),
    );
    const want = JSON.stringify([
      ["A", "readcow.example", "facade_domain"],
      ["B", "readother.example", "client_site"],
      ["A", "readsite.example", "both"],
    ]);
    if (got !== want) fail(`the server read's Facade domains were made as ${got}, not ${want}`);
    const logged = await db.query(
      `select change, field, before, after, changed_by from public.config_changes
       where client_id = $1 and table_name = 'client_domains' order by id`,
      [readA],
    );
    const gotLog = JSON.stringify(
      logged.rows.map((e) => [e.change, e.field, e.before, e.after, e.changed_by].join(" | ")),
    );
    const wantLog = JSON.stringify([
      "added | domain |  | readsite.example (Client site; owner: none yet; DNS: none yet; mail: none yet) | ",
      "changed | domain_role | readsite.example (Client site) | readsite.example (Client site and Facade domain) | ",
      "added | domain |  | readcow.example (Facade domain; owner: none yet; DNS: none yet; mail: none yet) | ",
    ]);
    if (gotLog !== wantLog)
      fail(`making the Facade domains was logged as ${gotLog}, not ${wantLog}`);
    // Every server-read address on a domain no other Client has is on a Facade domain of its own
    // Client; one on another Client's domain is kept, for the page to flag.
    const unlinked = await db.query(
      `select c.value from public.client_contacts c
       where c.kind = 'facade_email' and c.client_id in ($1, $2) and not exists (
         select 1 from public.client_domains d where d.client_id = c.client_id
           and d.role <> 'client_site' and d.name = lower(split_part(c.value, '@', 2)))
       order by c.value`,
      [readA, readB],
    );
    const gotUnlinked = JSON.stringify(unlinked.rows.map((r) => r.value));
    if (gotUnlinked !== JSON.stringify(["x@readother.example"]))
      fail(`the server-read addresses not on their Client's Facade domain are ${gotUnlinked}`);
  } catch (error) {
    fail(`making the server read's Facade domains failed: ${error.message}`);
  }

  try {
    await db.query(`insert into public.client_contacts (client_id, kind, value)
      values ('${readA}', 'own_email', 'o@gmail.example')`);
    await db.query(`insert into public.client_domains (client_id, name, role)
      values ('${readA}', 'readsiteonly.example', 'client_site')`);
  } catch (error) {
    fail(`adding an Own email failed: ${error.message}`);
  }
  const facade = (client, value) =>
    `insert into public.client_contacts (client_id, kind, value) values ('${client}', 'facade_email', '${value}')`;
  for (const [what, write, says] of [
    [
      "a Facade email on a Client site's domain",
      facade(readA, "info@readsiteonly.example"),
      "readsiteonly.example isn't one of Facade read A's Facade domains.",
    ],
    [
      "a Facade email on another Client's domain",
      facade(readA, "info@readother.example"),
      "readother.example isn't one of Facade read A's Facade domains.",
    ],
    [
      "a Facade email on a domain nobody has",
      facade(readA, "info@nowhere.example"),
      "nowhere.example isn't one of Facade read A's Facade domains.",
    ],
    [
      "a Facade email changed onto another domain",
      `update public.client_contacts set value = 'info@nowhere.example' where value = 'info@readcow.example'`,
      "nowhere.example isn't one of Facade read A's Facade domains.",
    ],
    [
      "an Own email on another domain turned into a Facade email",
      `update public.client_contacts set kind = 'facade_email' where value = 'o@gmail.example'`,
      "gmail.example isn't one of Facade read A's Facade domains.",
    ],
    ["a Facade email that isn't an address", facade(readA, "readcow.example"), null],
  ]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch (error) {
      if (says && error.message !== says)
        fail(`${what} was refused saying "${error.message}", not "${says}"`);
    }
  }
  // A Facade email on the Client's Facade domain, in any case, is taken.
  try {
    await db.query(facade(readA, "Sales@ReadCow.example"));
    await db.query(facade(readA, "jobs2@readsite.example"));
  } catch (error) {
    fail(`a Facade email on the Client's Facade domain was refused: ${error.message}`);
  }

  // Signed in, a Facade email is added, changed and removed, a server-read one included, each in
  // History with who; it can't be added as read from our servers, nor its forwarding or status set.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await signedIn(facade(readA, "new@readcow.example"));
    await signedIn(
      `update public.client_contacts set value = 'office@readcow.example' where value = 'info@readcow.example'`,
    );
    await signedIn(`delete from public.client_contacts where value = 'lsa@ReadCow.example'`);
    const { rows } = await db.query(
      `select change, field, before, after, changed_by from public.config_changes
       where id > $1 and table_name = 'client_contacts' and field = 'facade_email' order by id`,
      [since],
    );
    const got = JSON.stringify(
      rows.map((e) => [e.change, e.before, e.after, e.changed_by].join(" | ")),
    );
    const want = JSON.stringify([
      "added |  | new@readcow.example | stefan@example.com",
      "changed | info@readcow.example | office@readcow.example | stefan@example.com",
      "removed | lsa@ReadCow.example |  | stefan@example.com",
    ]);
    if (got !== want) fail(`a Facade email changed signed in was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`adding, changing or removing a Facade email signed in failed: ${error.message}`);
  }
  await refusedFromBrowser(
    facade(readA, "elsewhere@nowhere.example"),
    "add a Facade email on a domain that isn't the Client's",
  );
  await refusedFromBrowser(
    `insert into public.client_contacts (client_id, kind, value, origin, origin_date)
     values ('${readA}', 'facade_email', 'read@readcow.example', 'server read', '2026-10-29')`,
    "add a Facade email as read from our servers",
  );
  await refusedFromBrowser(
    `update public.client_contacts set forwards_to = '{x@y.example}' where value = 'office@readcow.example'`,
    "set where a Facade email forwards",
  );

  // Where a Facade email is shown, as a Facade phone (#112): logged under its Client with the
  // address. A Facade email removed first loses its places, logged with the address.
  try {
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await db.query(
      `insert into public.where_shown (contact_id, kind, domain_id)
       select c.id, 'client_site', d.id from public.client_contacts c, public.client_domains d
       where c.value = 'office@readcow.example' and d.name = 'readsite.example'`,
    );
    await db.query(
      `update public.where_shown set kind = 'ad', domain_id = null
       where contact_id = (select id from public.client_contacts where value = 'office@readcow.example')`,
    );
    await db.query(
      `insert into public.where_shown (contact_id, kind)
       select id, 'social_media' from public.client_contacts where value = 'office@readcow.example'`,
    );
    await db.query(`delete from public.client_contacts where value = 'office@readcow.example'`);
    const { rows } = await db.query(
      `select client_id, change, field, before, after from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const got = JSON.stringify(
      rows.map((e) =>
        [e.client_id === readA ? "A" : e.client_id, e.change, e.field, e.before, e.after].join(
          " | ",
        ),
      ),
    );
    const want = JSON.stringify([
      "A | added | where_shown |  | office@readcow.example (Client site readsite.example)",
      "A | changed | where_shown | office@readcow.example (Client site readsite.example) | office@readcow.example (Ad)",
      "A | added | where_shown |  | office@readcow.example (Social media)",
      "A | removed | where_shown | office@readcow.example (Ad) | ",
      "A | removed | where_shown | office@readcow.example (Social media) | ",
      "A | changed | forwards_to | office@readcow.example → owner@gmail.example | office@readcow.example → nowhere",
      "A | removed | facade_email | office@readcow.example | ",
    ]);
    if (got !== want) fail(`where a Facade email is shown was logged as ${got}, not ${want}`);
  } catch (error) {
    fail(`where a Facade email is shown failed: ${error.message}`);
  }

  // A contact written outside the app keeps its places right (#168 review 1, F1): a Facade email
  // that stops being one first loses its places, logged with the address; one moved to another
  // Client takes its places along, each logged as leaving the first and arriving at the second.
  try {
    await db.query(facade(readA, "kind@readcow.example"));
    await db.query(facade(readA, "moved@readcow.example"));
    const place = (value, kind, note) =>
      db.query(
        `insert into public.where_shown (contact_id, kind, note)
         select id, '${kind}', ${note ? `'${note}'` : "null"} from public.client_contacts
         where value = '${value}'`,
      );
    await place("kind@readcow.example", "other", "Leaflet");
    await place("kind@readcow.example", "ad");
    await place("moved@readcow.example", "ad");
    const since = (await db.query(`select max(id) as id from public.config_changes`)).rows[0].id;
    await db.query(
      `update public.client_contacts set kind = 'own_email' where value = 'kind@readcow.example'`,
    );
    await db.query(
      `update public.client_contacts set client_id = '${readB}' where value = 'moved@readcow.example'`,
    );
    const { rows } = await db.query(
      `select client_id, change, field, before, after from public.config_changes
       where id > $1 order by id`,
      [since],
    );
    const who = (id) => (id === readA ? "A" : id === readB ? "B" : id);
    const got = JSON.stringify(
      rows.map((e) => [who(e.client_id), e.change, e.field, e.before, e.after].join(" | ")),
    );
    const want = JSON.stringify([
      "A | removed | where_shown | kind@readcow.example (Leaflet) | ",
      "A | removed | where_shown | kind@readcow.example (Ad) | ",
      "A | removed | facade_email | kind@readcow.example | ",
      "A | added | own_email |  | kind@readcow.example",
      "A | removed | where_shown | moved@readcow.example (Ad) | ",
      "A | removed | facade_email | moved@readcow.example | ",
      "B | added | facade_email |  | moved@readcow.example",
      "B | added | where_shown |  | moved@readcow.example (Ad)",
    ]);
    if (got !== want)
      fail(`a contact's kind or Client changed with places was logged as ${got}, not ${want}`);
    const left = await db.query(
      `select count(*)::int as n from public.where_shown w
       join public.client_contacts c on c.id = w.contact_id where c.kind <> 'facade_email'`,
    );
    if (left.rows[0].n)
      fail(`${left.rows[0].n} place(s) stayed on a contact that isn't a Facade email`);
  } catch (error) {
    fail(`changing a contact's kind or Client with places failed: ${error.message}`);
  }
  for (const [what, write] of [
    [
      "a place for both a number and an address",
      `insert into public.where_shown (tracking_number_id, contact_id, kind)
       select 'n1', id, 'ad' from public.client_contacts where value = 'new@readcow.example'`,
    ],
    ["a place for neither", `insert into public.where_shown (kind) values ('ad')`],
    [
      "a place for an Own email",
      `insert into public.where_shown (contact_id, kind)
       select id, 'ad' from public.client_contacts where value = 'o@gmail.example'`,
    ],
  ]) {
    try {
      await db.query(write);
      fail(`${what} wasn't refused`);
    } catch {
      // refused, as it should be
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
}

if (failures.length) {
  console.error(`check-migrations: ${failures.length} problem(s)\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("check-migrations: every migration applies, and every rule holds.");
