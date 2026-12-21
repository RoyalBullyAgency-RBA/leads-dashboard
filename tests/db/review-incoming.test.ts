import type { Database } from "@/database.types";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { local, newUser } from "../support/database";

import { startOver } from "../../scripts/stack.ts";
beforeEach(() => startOver(process.env["LOCAL_SUPABASE_STACK"]));

it("routes a newly synced tracking number to its linked company", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const staff = await newUser();
  await admin
    .from("teammates")
    .insert({ user_id: staff.id, name: "River", role: "owner" })
    .throwOnError();
  const { db } = staff;
  const client = (
    await admin.from("clients").insert({ name: "Harbor" }).select("id").single().throwOnError()
  ).data;
  await admin
    .from("callsling_companies")
    .insert({ company_id: "821", company_name: "Harbor", client_id: client.id })
    .throwOnError();
  const rows = (
    [
      [
        "tracking_number",
        "822",
        { tracking_number_id: 822, tracking_phone_number: "5550123", company_id: 821 },
      ],
      ["call", "823", { call_id: 823, tracking_number_id: 822 }],
    ] as const
  ).map(([kind, callsling_id, payload]) => ({
    kind,
    callsling_id,
    payload,
    body: JSON.stringify(payload),
    feed: "sync",
    read_at: "2026-02-01T00:00:00Z",
  }));
  await admin.rpc("store_callsling_api_rows", { rows }).throwOnError();
  const page = (await db.rpc("activity_page", { page_size: 100 }).throwOnError()).data;
  expect(page.find((e) => e.event_id === "call:823")).toMatchObject({
    company_id: "821",
    client_id: client.id,
  });
});
