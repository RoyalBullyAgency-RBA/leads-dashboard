import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, expect, it } from "vitest";
import { startOver, supabaseSays } from "../../scripts/stack.ts";
import type { Database, Json } from "@/database.types";
import { local, newUser, type Db } from "../support/database";
import { routeMessages } from "./main-routing";
import { type StoredApiRow } from "./main-messages";

const at = "2026-02-01T00:00:00Z";
function row(kind: string, id: string, payload: Json, feed = "history", read_at = at) {
  return { kind, callsling_id: id, feed, read_at, payload, body: JSON.stringify(payload) };
}
async function legacy(db: Db) {
  const deliveries = (
    await db
      .from("callsling_deliveries")
      .select("id,received_at,content_type,body,payload")
      .eq("content_type", "application/json")
      .order("received_at", { ascending: false })
      .order("id")
      .throwOnError()
  ).data;
  const api = (
    await db
      .from("callsling_api_rows")
      .select("id,kind,callsling_id,feed,read_at,stored_at,body,payload")
      .neq("body", "{}")
      .order("stored_at", { ascending: false })
      .order("id")
      .throwOnError()
  ).data;
  const recordings = (
    await db.from("callsling_recordings").select("*").eq("call_id", "7").throwOnError()
  ).data;
  const companies = (
    await db
      .from("callsling_companies")
      .select("*")
      .in("company_id", ["1", "2"])
      .order("company_id")
      .throwOnError()
  ).data;
  const numbers = (
    await db
      .from("callsling_numbers")
      .select("*")
      .in("tracking_number_id", ["3", "5"])
      .order("tracking_number_id")
      .throwOnError()
  ).data;
  const clients = (
    await db
      .from("clients")
      .select(
        "id, name, flag, active, trade, service_area, owner_name, created_at, jobs_crm, jobs_intake, jobs_access",
      )
      .eq("name", "Harbor")
      .throwOnError()
  ).data;
  return { deliveries, api, recordings, companies, numbers, clients };
}

beforeEach(() => startOver(process.env["LOCAL_SUPABASE_STACK"]));

it("replays main readers and writers without rewriting historical activity", async () => {
  const { url, secretKey, publishableKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const staff = await newUser();
  await admin
    .from("teammates")
    .insert({ user_id: staff.id, name: "River", role: "owner" })
    .throwOnError();
  const { db } = staff;
  const client = (
    await admin.from("clients").insert({ name: "Harbor" }).select().single().throwOnError()
  ).data;
  await admin
    .from("callsling_companies")
    .insert([
      { company_name: "Same", company_id: "1", client_id: client.id },
      { company_name: "Same", company_id: "2" },
    ])
    .throwOnError();
  await admin
    .from("callsling_numbers")
    .insert({ tracking_number_id: "3", phone_number: "5550101", company_id: "1", source: "Search" })
    .throwOnError();
  await admin
    .from("callsling_recordings")
    .insert({ call_id: "7", recording_url: "private", stored_at: at, bytes: 45 })
    .throwOnError();
  const wall = "2026-01-12 12:00:00";
  const rows = [
    row("campaign", "4", { time_zone: "America/Los_Angeles" }),
    row("tracking_number", "3", { campaign_id: 4 }),
    row("call", "7", { call_id: 7, tracking_number_id: 3, call_date: wall, call_status: "MiSsEd" }),
    row("tracking_number", "5", {
      tracking_number_id: 5,
      company_id: 1,
      tracking_phone_number: "5550125",
    }),
    row("call", "11", {
      call_id: 11,
      call_status: "Answered",
      direction: "Outbound",
      tracking_number_id: 5,
      caller_phone_number: "555-0125",
      tracking_phone_number: "5550199",
    }),
    row("call", "8", { call_id: 8, call_date: wall }),
    row("text", "7", { text_id: 7, text_body: "old", text_type: "Incoming" }),
    row(
      "text",
      "7",
      { text_id: 7, text_body: "corrected", text_type: "Incoming" },
      "sync",
      "2026-02-02T00:00:00Z",
    ),
    row("text", "8", { text_id: 8, text_date: wall, company_id: 2 }),
  ];
  const write = () => admin.rpc("store_callsling_api_rows", { rows }).throwOnError();
  expect((await write()).data).toBe(rows.length);
  const hook = (id: number) => ({
    headers: {},
    content_type: "application/json",
    received_at: at,
    body: "private",
    payload: {
      event: "user.text",
      timestamp: 1769000000,
      text: {
        sms_id: id,
        text_id: 99,
        direction: "Outbound",
        tracking_number_id: 3,
        text_body: "Hello",
      },
    },
  });
  await admin
    .from("callsling_deliveries")
    .insert([
      hook(7),
      hook(7),
      hook(9),
      {
        ...hook(11),
        payload: {
          timestamp: 1769000000,
          call: {
            call_id: 11,
            call_status: "missed",
            direction: "Inbound",
            company: { company_id: 2, company_name: "Same" },
            campaign: { campaign_id: 4, campaign_name: "West" },
          },
        },
      },
    ])
    .throwOnError();
  const initial = await legacy(db);
  expect(initial.companies.map((c) => c.client_id)).toEqual([client.id, null]);
  expect(initial.recordings[0]?.bytes).toBe(45);
  expect(initial.deliveries).toHaveLength(4);
  expect(initial.api).toHaveLength(rows.length);
  expect(initial.clients[0]?.id).toBe(client.id);
  expect(initial.numbers[0]?.tracking_number_id).toBe("3");

  // Reapply the activity migrations to the populated stack in one CLI statement.
  const replay = resolve(".stack/activity-replay.sql");
  const sql = [
    "20261221120000_activity_sources.sql",
    "20261221130000_activity_page.sql",
    "20261221140000_activity_compatibility.sql",
  ]
    .map((file) => readFileSync(resolve("supabase/migrations", file), "utf8"))
    .join("\n");
  writeFileSync(replay, "do $upgrade$ begin execute $ddl$" + sql + "$ddl$; end $upgrade$;");
  expect(supabaseSays(["db", "query", "--file", replay]).ok).toBe(true);
  const read = () => db.rpc("activity_page", { page_size: 100 }).throwOnError();
  const [first, second, concurrent] = await Promise.all([
    write(),
    write(),
    admin.from("callsling_deliveries").insert(hook(10)).select("id").single().throwOnError(),
  ]);
  expect([first.data, second.data]).toEqual([0, 0]);
  const after = await legacy(db);
  expect({
    ...after,
    deliveries: after.deliveries.filter((d) => d.id !== concurrent.data.id),
  }).toEqual(initial);
  const routing = routeMessages({
    deliveries: after.deliveries,
    companies: after.companies,
    numbers: after.numbers,
    apiRows: after.api.map((a): StoredApiRow => {
      const { kind, feed } = a;
      if (
        (kind !== "call" &&
          kind !== "text" &&
          kind !== "campaign" &&
          kind !== "tracking_number" &&
          kind !== "company") ||
        (feed !== "history" && feed !== "sync")
      )
        throw new Error("Invalid API row");
      return { ...a, kind, feed };
    }),
  });
  const messages = [...routing.messagesFor(client.id), ...routing.unassigned.messages];
  const page = (await read()).data;
  expect(page).toHaveLength(7);
  expect(page).toHaveLength(messages.length);
  for (const m of messages) {
    const event = page.find((e) => e.event_id === m.key);
    expect(event).toEqual({
      event_id: m.key,
      occurred_at: event?.occurred_at,
      direction: m.direction,
      message_body: m.body,
      status: m.status,
      tracking_number_id: m.trackingNumberId,
      company_id: m.company?.id ?? null,
      client_id: m.company?.id === "1" ? client.id : null,
      source: routing.sourceOf(m),
      recording_key: m.key === "call:7" ? "7" : null,
      shown_feed: m.shown.feed,
      feeds: [...new Set([m.shown, ...m.others].map((v) => v.feed))].sort(),
      versions: m.others.length + 1,
    });
    expect(Date.parse(event?.occurred_at ?? "")).toBe(m.at.getTime());
  }
  expect((await read()).data).toEqual(page);
  const head = (await db.rpc("activity_page", { page_size: 1 }).throwOnError()).data;
  expect(head).toEqual(page.slice(0, 1));
  const cursor = head[0];
  if (!cursor) throw new Error("Missing cursor");
  expect(
    (
      await db.rpc("activity_page", {
        page_size: 100,
        before_id: cursor.event_id,
        before_time: cursor.occurred_at,
      })
    ).data,
  ).toEqual(page.slice(1));
  expect((await db.rpc("activity_page", { page_size: 101 })).data).toEqual([]);
  expect(
    (await createClient<Database>(url, publishableKey).rpc("activity_page", { page_size: 1 }))
      .error,
  ).toBeTruthy();
  const outsider = await newUser();
  expect((await outsider.db.rpc("activity_page", { page_size: 10 })).data).toEqual([]);
  expect(await legacy(outsider.db)).toEqual({
    api: [],
    clients: [],
    companies: [],
    numbers: [],
    deliveries: [],
    recordings: [],
  });
  expect((await db.rpc("store_callsling_api_rows", { rows })).error).toBeTruthy();
});
