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
//   keeps what it has, its Client above all (#69);
// - a call whose API row names a recording is queued for download once, the row is stored
//   whatever it says, and a queued recording goes to one download run at a time (#71). The
//   recordings queue is read-only from the browser. A recording marked gone at CallSling is never
//   handed out again, and Health's recordings row is rated from the queue (#99).
// - Health and its change log are read-only from the browser; a change of a row's status is logged
//   once, the same status again adds nothing, and a logged change is never altered; "failing
//   since" is kept while a row stays failed; the database's own check rates the sync, webhook and
//   refused-deliveries rows as spec #95 says (#96).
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
  "callsling_recordings",
  "health",
  "health_changes",
];
// No browser reads these.
const HIDDEN = ["callsling_sync_tickets", "callsling_connection"];

// Rows a migration finds already there, put in just before it runs, as they were live (#99: the
// recordings CallSling no longer has, marked gone by the migration itself). Each is checked below.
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

    // Start from a queue of kept recordings only, tried in turn.
    await db.query(`delete from public.callsling_recordings`);
    const add = (id, minutesAgo, columns = {}) =>
      db.query(
        `insert into public.callsling_recordings
           (call_id, recording_url, last_tried_at, attempts, stored_at, last_error, first_404_at, gone_at)
         values ($1, 'https://callsling.com/recording-' || $1, now() - make_interval(mins => $2), $7,
                 $3, $4, $5, $6)`,
        [
          id,
          minutesAgo,
          "stored_at" in columns ? columns.stored_at : new Date().toISOString(),
          columns.last_error ?? null,
          columns.first_404_at ?? null,
          columns.gone_at ?? null,
          columns.attempts ?? 1,
        ],
      );
    for (const [id, ago] of [
      ["970001", 30],
      ["970002", 20],
      ["970003", 10],
    ])
      await add(id, ago);
    await expectRecordings("ok", "3 kept, 0 waiting, 0 gone at CallSling.", "with every copy kept");

    const broken = { stored_at: null, last_error: "Couldn't keep it in the app's storage: full" };
    await add("970004", 3, broken);
    await add("970005", 2, broken);
    await expectRecordings("ok", "2 waiting", "after 2 failed tries");
    await add("970006", 1, broken);
    await expectRecordings(
      "failed",
      "The last 3 tries failed: Couldn't keep it",
      "after 3 failed tries",
    );

    // 404s still in their day of grace, and a gone recording, don't turn it red.
    await db.query(
      `delete from public.callsling_recordings where call_id in ('970004', '970005', '970006')`,
    );
    const notFound = {
      stored_at: null,
      last_error: "CallSling's audio file answered HTTP 404.",
      first_404_at: new Date().toISOString(),
    };
    await add("970007", 3, notFound);
    await add("970008", 2, notFound);
    await add("970009", 1, { ...notFound, gone_at: new Date().toISOString() });
    await expectRecordings("warn", "2 answered 404", "with 404s in their day of grace");
    await expectRecordings("warn", "1 gone at CallSling", "with a gone recording");
    await db.query(`delete from public.callsling_recordings where call_id in ('970007', '970008')`);
    await expectRecordings("ok", "3 kept, 0 waiting, 1 gone at CallSling.", "with only a gone one");

    // One recording failing try after try behind older kept ones (Sol's review of #106).
    await add("970010", 1, { ...broken, attempts: 2 });
    await expectRecordings("ok", "1 waiting", "with a recording failed twice behind kept ones");
    await db.query(`update public.callsling_recordings set attempts = 3 where call_id = '970010'`);
    await expectRecordings(
      "failed",
      "1 has failed its last 3 tries: Couldn't keep it",
      "with a recording failed 3 times behind kept ones",
    );
    await db.query(`delete from public.callsling_recordings where call_id = '970010'`);

    // A 404's day of grace ends after a day, even before it is marked gone (Sol's review of #106).
    const expired = {
      ...notFound,
      first_404_at: new Date(Date.now() - 30 * 3_600_000).toISOString(),
    };
    await add("970011", 3, { ...expired, attempts: 2 });
    await expectRecordings("ok", "1 waiting", "with a 404 past its day behind kept ones");
    await add("970012", 2, { ...expired, attempts: 2 });
    await add("970013", 1, { ...expired, attempts: 2 });
    await expectRecordings(
      "failed",
      "The last 3 tries failed: CallSling's audio file answered HTTP 404.",
      "after 3 tries with 404s past their day",
    );
    await db.query(
      `delete from public.callsling_recordings where call_id in ('970011', '970012', '970013')`,
    );

    await db.query(
      `update public.callsling_recordings set last_tried_at = null, claimed_until = null
       where call_id = '970009'`,
    );
    const handed = (await db.query(`select * from public.claim_callsling_recording(300)`)).rows;
    if (handed.some((r) => r.call_id === "970009")) fail("a gone recording was handed out again");
  } catch (error) {
    fail(`gone recordings or Health's recordings row failed: ${error.message}`);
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
