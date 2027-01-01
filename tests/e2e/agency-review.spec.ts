import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("Returning to Agency preserves the default Leads window", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const id = "01234567-1234-4567-8123-012345678901";
  await createClient<Database>(url, secretKey)
    .from("clients")
    .insert({ id, name: "Bluebonnet HVAC" })
    .throwOnError();
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  const period = "Dec 1, 2026 – Dec 15, 2026";
  await expect(page.getByRole("main")).toContainText(period);
  await shot("leads");
  await page.getByRole("button", { name: /Switch workspace/ }).click();
  await page.getByRole("link", { name: "Agency (all clients)" }).click();
  await expect(page.getByRole("main")).toContainText(period);
  await expect(page.getByRole("link", { name: /Bluebonnet HVAC/ })).toBeVisible();
  await shot("agency");
  await page.goBack();
  await expect(page.getByRole("main")).toContainText(period);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Agency" })
    .click();
  await expect(page.getByRole("main")).toContainText(period);
  await expect(page.getByRole("link", { name: /Bluebonnet HVAC/ })).toBeVisible();
  await shot("agency-sidebar");
});
