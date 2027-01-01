import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I search Clients by business or company and see its links", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  const other = "01234567-1234-4567-8123-012345678902";
  await db
    .from("clients")
    .insert([
      { id, name: "Bluebonnet HVAC", active: false },
      { id: other, active: true, name: "Bluebonnet HVAC" },
      ...Array.from({ length: 51 }, (_, i) => ({
        id: "11234567-1234-4567-8123-" + String(i).padStart(12, "0"),
        active: true,
        name: "Prairie " + String(i).padStart(2, "0"),
      })),
    ])
    .throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet Air", client_id: id })
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({ tracking_number_id: "74", company_id: "17", phone_number: "5125550110" })
    .throwOnError();
  const payload = {
    call_id: "51",
    tracking_number_id: "74",
    direction: "incoming",
    caller_phone_number: "2545555999",
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: "51",
      payload,
      body: JSON.stringify(payload),
      read_at: "2026-12-09T12:00:00Z",
    })
    .throwOnError();
  await page.goto("/dashboard?month=2026-12");
  await signIn(page, user);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route("**/_serverFn/**", async (route) => {
    reads++;
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(page.getByText("Loading workspace…")).toBeVisible();
  await expect(page.getByRole("button", { name: /Switch workspace/ })).toBeEnabled();
  release();
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  await expect(main.getByRole("link", { name: /Bluebonnet HVAC/ })).toHaveCount(2);
  await expect(main.getByRole("link", { name: /No linked companies/ }).first()).toHaveAttribute(
    "href",
    new RegExp(other),
  );
  await shot("clients");
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByText("Prairie 50")).toBeVisible();
  await shot("next");
  await search.fill("hvac");
  await expect(main.getByRole("link")).toHaveCount(2);
  await search.fill("missing");
  await expect(main.getByText("No matching clients.")).toBeVisible();
  await shot("no-matches");
  await search.clear();
  await expect(main.getByText("Prairie 00")).toBeVisible();
  await search.fill("Bluebonnet Air");
  const match = main.getByRole("link");
  await expect(match).toContainText("1 linked · Bluebonnet Air");
  expect(reads).toBe(1);
  await page.unroute("**/_serverFn/**");
  await shot("directory");
  await match.click();
  await expect(page).toHaveURL(new RegExp(id + "/overview"));
  await expect(main.getByRole("heading", { name: /Overview|Bluebonnet/ }).first()).toBeVisible();
  await expect(main).toContainText("1 call including repeats");
  const nav = page.getByRole("navigation", { name: "Main" });
  const overview = nav.getByRole("link", { name: "Overview", exact: true });
  await expect(overview).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Leads", exact: true })).toHaveAttribute(
    "href",
    /leads.*month=2026-12/,
  );
  await shot("overview");
  await db
    .from("callsling_companies")
    .insert({ company_id: "18", company_name: "Central Air", client_id: id })
    .throwOnError();
  let revisit = 0;
  await page.route("**/_serverFn/**", async (route) => {
    revisit++;
    await route.continue();
  });
  await page.goBack();
  await expect(main.getByText("2 linked · Bluebonnet Air, Central Air")).toBeVisible();
  expect(revisit).toBe(1);
  await shot("updated-links");
});
