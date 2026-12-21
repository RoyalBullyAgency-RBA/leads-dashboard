import type { Database } from "@/database.types";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { local, newUser } from "../support/database";

import { startOver } from "../../scripts/stack.ts";
beforeEach(() => startOver(process.env["LOCAL_SUPABASE_STACK"]));

it("routes a tracking number first seen in a webhook to its linked company", async () => {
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
  const call = {
    event: "user.call",
    call: {
      call_id: 824,
      tracking_number_id: 822,
      tracking_phone_number: "5550123",
      company: { company_id: 821, company_name: "Harbor" },
      campaign: { campaign_id: 825, campaign_name: "West" },
    },
  };
  const sms = {
    event: "user.text",
    text: { sms_id: 826, tracking_number_id: 822, direction: "Outbound", text_body: "Hello" },
  };
  for (const payload of [call, sms]) {
    await admin
      .from("callsling_deliveries")
      .insert({
        headers: {},
        content_type: "application/json",
        body: JSON.stringify(payload),
        payload,
      })
      .throwOnError();
  }
  const page = (await db.rpc("activity_page", { page_size: 100 }).throwOnError()).data;
  expect(page.find((e) => e.event_id === "call:824")?.client_id).toBe(client.id);
  expect(page.find((e) => e.event_id === "text:826")).toMatchObject({
    company_id: "821",
    client_id: client.id,
  });
});
