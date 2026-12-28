import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I review existing links and explicitly unlink a company without losing its history", async ({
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
  const prairie = page.getByRole("checkbox", { name: /Prairie/ });
  const save = page.getByRole("button", { name: "Save changes" });
  await expect(manage).toBeEnabled();
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "GET" && ++reads === 1) await held;
    await route.continue();
  });
  await manage.click();
  await expect(page.getByText("Loading companies…")).toBeVisible();
  await expect(save).toBeDisabled();
  release();
  await expect(air).toBeChecked();
  expect(reads).toBe(1);
  await air.uncheck();
  await page.getByRole("button", { name: "Cancel" }).click();
  await manage.click();
  await expect(air).toBeChecked();
  expect(reads).toBe(2);
  await page.unroute("**/_serverFn/**");
  await prairie.check();
  for (const client_id of [id, null])
    await db
      .from("callsling_companies")
      .update({ client_id })
      .eq("company_id", "18")
      .throwOnError();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Company links changed");
  await expect(air).toBeChecked();
  await expect(prairie).not.toBeChecked();
  await shot("refreshed");
  await prairie.check();
  await save.click();
  await expect(page.getByText(/2 linked/)).toBeVisible();
  await manage.click();
  await air.uncheck();
  await prairie.uncheck();
  await expect(page.getByText(/Saving will unlink Bluebonnet Air, Prairie Roofing/)).toBeVisible();
  await shot("manage");
  let finish = () => {};
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let writes = 0;
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "POST") {
      writes++;
      await pending;
    }
    await route.continue();
  });
  await save.click();
  await expect(page.getByText("Saving changes…")).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(air).toBeDisabled();
  finish();
  const empty = page.getByRole("link", { name: /Flying Cow Roofing.*No linked/ });
  await expect(empty).toBeVisible();
  expect(writes).toBe(1);
  await shot("removed");
  await empty.click();
  await page.getByRole("button", { name: "Link companies" }).click();
  await expect(air).toHaveAccessibleName(/1 call · 0 texts/);
  await air.check();
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/clients/" + id + "/overview?range=all");
  await expect(page.getByRole("main")).toContainText(/1 call.*including repeats/);
  await shot("relinked");
  await page.goto("/clients");
  await manage.click();
  await air.uncheck();
  await db
    .from("teammates")
    .update({ role: "member", version: 2 })
    .eq("user_id", user.id)
    .throwOnError();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Only owners and admins");
  await shot("permission-changed");
  await page.reload();
  await expect(
    page.getByRole("link", { name: /Flying Cow Roofing.*1 linked · Bluebonnet Air/ }),
  ).toBeVisible();
  await expect(manage).toHaveCount(0);
  await shot("member");
});
