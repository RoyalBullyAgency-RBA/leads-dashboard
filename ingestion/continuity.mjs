import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { handleCallSlingWebhook } from "./supabase/functions/_shared/callsling-webhook.ts";

const db = new PGlite();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const apply = async (dir) => {
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(dir + "/" + file, "utf8"));
};

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    grant usage on schema auth to anon,authenticated,service_role;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean);
    create table storage.objects(bucket_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select on storage.objects to authenticated;
  `);
  await apply("supabase/migrations");
  await db.exec(`
    insert into auth.users values ('00000000-0000-4000-8000-000000000001','river@test.local',now());
    insert into public.staff(user_id,email) select id,email from auth.users;
    insert into storage.objects values ('callsling-recordings');
    update public.callsling_sync set paused_until=now()+interval '10 minutes',
      recent_cycle='{"next":{"read":0,"page":2}}';
    insert into public.callsling_api_rows(kind,callsling_id,feed,read_at,body,payload)
      values ('text','42','history',now(),'{"text_id":42,"text_body":"Saved"}','{"text_id":42,"text_body":"Saved"}');
  `);
  const snapshot = () => rows("select * from public.callsling_sync");
  const before = await snapshot();
  await apply("activity");
  const body = JSON.stringify({ event: "user.text", text: { sms_id: 43, text_body: "Replayed" } });
  const key = "local-signature";
  for (let i = 0; i < 2; i++) {
    const response = await handleCallSlingWebhook(
      new Request("http://localhost/webhook", {
        method: "POST",
        body,
        headers: {
          "content-type": "application/json",
          "x-signature": createHmac("sha256", key).update(body).digest("hex"),
        },
      }),
      {
        signatureKey: async () => key,
        refused: async (reason) => assert.fail(reason),
        store: async (d) => {
          await rows(
            "insert into callsling_deliveries(content_type,headers,body,body_base64,payload) values ($1,$2,$3,$4,$5)",
            [d.contentType, d.headers, d.body, d.bodyBase64, d.payload],
          );
        },
      },
    );
    assert.equal(response.status, 200);
  }
  assert.deepEqual(await rows("select body from callsling_deliveries"), [{ body }, { body }]);
  await db.exec(`set role authenticated;
    set request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000001"}';
    set storage.operation='storage.object.get_authenticated';`);
  assert.deepEqual(await rows("select bucket_id from storage.objects"), [
    { bucket_id: "callsling-recordings" },
  ]);
  const page = () => rows("select event_id,message_body from activity_page(100) order by event_id");
  const expected = [
    { event_id: "text:42", message_body: "Saved" },
    { event_id: "text:43", message_body: "Replayed" },
  ];
  assert.deepEqual(await page(), expected);
  assert.deepEqual(await page(), expected);
  await db.exec("reset role");
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(
    await rows("select public from storage.buckets where id='callsling-recordings'"),
    [{ public: false }],
  );
  console.log("Stored history and webhook replay passed during a persistent sync pause.");
} finally {
  await db.close();
}
