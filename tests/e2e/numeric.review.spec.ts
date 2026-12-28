import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("Find the job number in a call note", async ({ page, shot }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: id })
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({
      tracking_number_id: "44",
      company_id: "17",
      phone_number: "2545559999",
      source: "Google Ads",
    })
    .throwOnError();
  const payload = {
    call_id: "1",
    tracking_number_id: "44",
    caller_phone_number: "2545555800",
    direction: "inbound",
    call_status: "missed",
    notes: "Job 87654321",
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: "1",
      payload,
      body: JSON.stringify(payload),
      read_at: "2026-12-12T12:00:00Z",
    })
    .throwOnError();
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  const phone = page.getByText("(254) 555-5800");
  await expect(phone).toBeVisible();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(page.getByLabel("Show hidden")).toBeVisible();
  await shot("options");
  await page.keyboard.press("Escape");
  const search = page.getByRole("searchbox");
  await search.fill("Job 87654321");
  await expect(page).toHaveURL(/Job/);
  await expect(page.getByRole("status").filter({ hasText: "Loading conversations" })).toHaveCount(
    0,
  );
  await expect(phone).toBeVisible();
  await shot("job");
  await search.fill("87654321");
  await expect(page).toHaveURL(/q=.*87654321/);
  await expect(page).not.toHaveURL(/Job/);
  await expect(page.getByRole("status").filter({ hasText: "Loading conversations" })).toHaveCount(
    0,
  );
  await expect(phone).toBeVisible();
  await shot("number");
});
