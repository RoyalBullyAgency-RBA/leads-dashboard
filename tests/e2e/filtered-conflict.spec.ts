import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("A stale unlink warns even when the client leaves the search results", async ({
  page,
  shot,
}) => {
  const user = await newTeammate("Stefan", "admin");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Flying Cow Roofing" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert([
      { company_id: "17", company_name: "Bluebonnet Air", client_id: id },
      { company_id: "18", company_name: "Prairie Roofing" },
    ])
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({ company_id: "17", tracking_number_id: "44", phone_number: "2545559999" })
    .throwOnError();
  const payload = {
    call_id: "12",
    tracking_number_id: "44",
    company_id: "17",
    caller_phone_number: "2545555800",
    direction: "inbound",
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: "12",
      payload,
      body: JSON.stringify(payload),
      read_at: "2024-01-05T12:00:00Z",
    })
    .throwOnError();
  await page.goto("/clients");
  await signIn(page, user);
  const manage = page.getByRole("button", { name: /Manage Flying Cow Roofing/ });
  const air = page.getByRole("checkbox", { name: /Bluebonnet Air/ });

  const save = page.getByRole("button", { name: "Save changes" });
  await expect(manage).toBeEnabled();
  await page.getByLabel("Search clients by business or company").fill("Bluebonnet Air");
  await manage.click();
  await air.uncheck();
  await db
    .from("callsling_companies")
    .update({ client_id: null })
    .eq("company_id", "17")
    .throwOnError();
  await save.click();
  await expect(
    page.getByRole("link", { name: /Flying Cow Roofing/, includeHidden: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Company links changed");
  await shot("filtered-conflict");
});
