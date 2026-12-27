import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database } from "@/database.types";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";

it.each([
  ["Please confirm my appointment and service start-time.", "Other"],
  ["Please confirm my appointment and service start time.", "Other"],
  ["Please resend my invoice and install time-delay relays on both pumps.", "Inquiry"],
  ["Please confirm my appointment and replace time-delay fuses.", "Inquiry"],
  ["Please resend my invoice and repair estimate together.", "Other"],
  ["Please confirm my appointment and service visit December 30.", "Other"],
  ["Please confirm my appointment and replace the time switch on my boiler.", "Inquiry"],
  ["Please resend my invoice and install a time clock for the pool pump.", "Inquiry"],
  ["Please resend my invoice and repair estimate.", "Other"],
  ["Please resend my invoice and repair estimate today.", "Other"],
  ["Please confirm my appointment and service visit tomorrow.", "Other"],
  ["Please resend my invoice and repair the heater today.", "Inquiry"],
  ["Please resend my invoice and repair estimate today and service receipt tomorrow.", "Other"],
  [
    "Please resend my invoice and repair estimate today and service the heater tomorrow.",
    "Inquiry",
  ],
  ["Please resend my invoice and repair cost estimate.", "Other"],
  ["Please confirm my inspection appointment and repair follow-up visit.", "Other"],
  ["Please resend my invoice and repair the heater.", "Inquiry"],
  ["Please confirm my inspection and repair time for the appointment.", "Other"],
  ["Please confirm my appointment and repair the heater before the visit.", "Inquiry"],
  ["Please resend my parts and service charges for the invoice.", "Other"],
  ["Please resend my invoice and install two new heaters during your next visit.", "Inquiry"],
  ["Please confirm my inspection and repair follow-up visit.", "Other"],
  ["Please resend my parts and service tax invoice and repair two heaters.", "Inquiry"],
  ["Please confirm my installation and service site appointment and install 2 heaters.", "Inquiry"],
  ["Please resend my parts and service maintenance receipt.", "Other"],
  ["Please confirm my inspection and repair site visit.", "Other"],
  ["Please resend my parts and service tax invoice.", "Other"],
  ["Please resend my invoice and repair 3 heaters.", "Inquiry"],
  ["Please confirm my AC inspection and repair appointment.", "Other"],
  ["Please confirm my AC repair appointment and install two new heaters.", "Inquiry"],
  ["Can you replace both furnaces and resend my invoice?", "Inquiry"],
  ["Please confirm my AC repair appointment for tomorrow.", "Other"],
  ["Please resend my invoice and install a new heater.", "Inquiry"],
  ["Can you repair my AC and resend my invoice?", "Inquiry"],
])("classifies the requested action in %s", async (text_body, verdict) => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const user = await newUser();
  await onTeam(user.id, "Taylor", "member");
  const workspace = (
    await admin.from("clients").insert({ name: "Lake" }).select().single().throwOnError()
  ).data.id;
  const company_id = user.id;
  await admin
    .from("callsling_companies")
    .insert({ company_id, client_id: workspace, company_name: "Lake HVAC" })
    .throwOnError();
  const payload = {
    company_id,
    text_id: user.id,
    text_type: "Incoming",
    sender_phone_number: "2545550001",
    text_body,
  };
  await admin
    .from("callsling_api_rows")
    .insert({
      kind: "text",
      callsling_id: user.id,
      feed: "sync",
      read_at: "2026-04-10",
      payload,
      body: JSON.stringify(payload),
    })
    .throwOnError();
  const read = async (show_all: boolean) =>
    (
      await user.db
        .rpc("lead_page", {
          workspace,
          since_at: "2026-04-01",
          until_at: "2026-05-01",
          page_index: 0,
          show_all,
        })
        .throwOnError()
    ).data;
  expect.soft(await read(true)).toMatchObject({ rows: [{ verdict }] });
  expect(await read(false)).toMatchObject({ count: verdict === "Inquiry" ? 1 : 0 });
});
