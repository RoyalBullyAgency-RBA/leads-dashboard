import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("Distinguish missing current history from measured zero", async ({ page, shot }) => {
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
  const payload = {
    text_id: "1",
    company_id: "17",
    text_type: "inbound",
    text_body: "Hello",
    sender_phone_number: "2545555800",
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "text",
      feed: "history",
      callsling_id: "1",
      payload,
      body: JSON.stringify(payload),
      read_at: "2026-10-01T12:00:00Z",
    })
    .throwOnError();
  await page.goto("/clients/" + id + "/overview?month=2026-11&compare=false");
  await signIn(page, user);
  await expect(page.getByText(/No activity in this period/)).toBeVisible();
  await shot("covered");
  await page.goto("/clients/" + id + "/overview?month=2026-09&compare=false");
  await expect(page.getByText(/Sep 1, 2026/)).toBeVisible();
  await expect(page.getByText("No history for this period.")).toBeVisible();
  await expect(page.getByText("Total contacts")).toHaveCount(0);
  await expect(page.getByText("Call volume")).toHaveCount(0);
  await shot("uncovered");
  await expect(page.getByText(/No activity in this period/)).toHaveCount(0);
});
