import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { onlyEmailTo } from "../support/mailbox";
import { expect, test } from "./fixtures";
test("I confirm an emailed Auth invitation and join exactly once", async ({ page, shot }) => {
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const { data } = await db
    .from("invites")
    .insert({ role: "member", made_by: null })
    .select()
    .single()
    .throwOnError();
  await page.goto("/join/" + data.token + "?delivery=auth");
  const email = "mail-invite@test.local";
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me an invitation" }).click();
  await expect(page.getByText(/Check your email for the invitation/)).toBeVisible();
  await expect(page.getByRole("button", { name: /invitation/i })).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).not.toBeEditable();
  await shot("mail");
  const sent = await onlyEmailTo(email);
  await page.setContent(sent.html);
  await page.getByRole("link").click();
  await expect(page.getByLabel("New password", { exact: true })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("local-example-password-1");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page.getByText("Signed in as " + email + ".")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Mia Frost");
  await shot("confirmed");
  await page.getByRole("button", { name: "Join the team" }).click();
  await expect(page.getByRole("heading", { name: /^(Overview|Dashboard)$/ })).toBeVisible();
  await shot("joined");
  expect((await db.from("invites").select("id").eq("id", data.id).throwOnError()).data).toEqual([]);
});
