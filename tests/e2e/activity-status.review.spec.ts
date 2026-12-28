import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("Recent activity distinguishes an answered call", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: id })
    .throwOnError();
  const messages = ["I need an AC repair", "Please call back", "We offer SEO services", "Hello"];
  await db
    .from("callsling_api_rows")
    .insert(
      messages.map((text_body, i) => {
        const callsling_id = String(i + 1);
        const payload = {
          text_id: callsling_id,
          company_id: "17",
          text_type: "inbound",
          text_body,
          sender_phone_number: i < 2 ? "12545555800" : "254555580" + i,
        };
        return {
          kind: "text",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: "2026-12-1" + (4 - i) + "T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({
      tracking_number_id: "74",
      company_id: "17",
      phone_number: "5125550110",
      source: "Google Ads",
    })
    .throwOnError();
  await db
    .from("callsling_api_rows")
    .insert(
      ["2026-10-01", "2026-11-08", "2026-12-03", "2026-12-04", "2026-12-09"].map((date, i) => {
        const callsling_id = "call" + i;
        const payload = {
          call_id: callsling_id,
          tracking_number_id: "74",
          direction: "incoming",
          call_status: "answered",
          caller_phone_number: "2545555999",
          transcript: [{ speaker: "caller", text: "I need an estimate" }],
        };
        return {
          kind: "call",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: date + "T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/clients/" + id + "/overview?month=2026-12");
  await signIn(page, user);
  await page.getByRole("tab", { name: "All 4" }).click();
  await page
    .locator("dl")
    .getByRole("button", { name: /^Inquiries/ })
    .getByText("2", { exact: true })
    .click();
  const row = page
    .getByRole("tabpanel")
    .getByRole("link")
    .filter({ hasText: "I need an estimate" });
  await expect(row).toBeVisible();
  await shot("answered-call");
  await expect(row).toContainText(/answered/i);
});
