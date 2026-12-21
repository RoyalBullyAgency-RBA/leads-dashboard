import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I open Leads and see one conversation per active contact", async ({ page, shot }) => {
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
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  await expect(page.getByText("2 conversations", { exact: true })).toBeVisible();
  await expect(page.getByText("(254) 555-5800")).toHaveCount(1);
  await expect(page.getByText("Inquiry", { exact: true })).toBeVisible();
  await expect(page.getByText("Unclear", { exact: true })).toBeVisible();
  await expect(page.getByText("We offer SEO services")).toHaveCount(0);
  await shot("leads");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/_serverFn/**", async (route) => {
    requests++;
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Show Spam and Other" }).click();
  try {
    await expect(page.getByText("Loading conversations…")).toBeVisible();
    expect(requests).toBe(1);
  } finally {
    release();
  }
  await expect(page.getByText("We offer SEO services")).toBeVisible();
  await page.getByRole("link", { name: "Hide Spam and Other" }).click();
  await expect(page.getByText("2 conversations", { exact: true })).toBeVisible();
  expect(requests).toBe(2);
});
