import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I create a client with no links or several companies and open its workspace", async ({
  page,
  shot,
}) => {
  const user = await newTeammate("Stefan", "owner");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert(
      ["BigSky Solar Installs", "BigSky Solar Service", "Test company", "Bluebonnet Air"].map(
        (company_name, i) => ({
          company_id: String(i + 1),
          company_name,
          client_id: i === 3 ? id : null,
        }),
      ),
    )
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert(
      ["1", "2", "3", "1"].map((company_id, i) => ({
        company_id,
        tracking_number_id: String(i + 1),
        phone_number: "512555010" + i,
      })),
    )
    .throwOnError();
  for (const tracking_number_id of ["1", "2", "3", "1"]) {
    const payload = {
      call_id: tracking_number_id,
      tracking_number_id,
      direction: "incoming",
      caller_phone_number: "254555599" + tracking_number_id,
    };
    await db
      .from("callsling_api_rows")
      .insert({
        kind: "call",
        feed: "history",
        callsling_id: tracking_number_id,
        payload,
        body: JSON.stringify(payload),
        read_at: "2026-12-09T12:00:00Z",
      })
      .throwOnError();
  }
  const text = {
    text_id: "90",
    tracking_number_id: "2",
    text_type: "incoming",
    sender_phone_number: "2545555992",
  };
  await db
    .from("callsling_api_rows")
    .insert(
      ["history", "sync"].map((feed) => ({
        kind: "text",
        feed,
        callsling_id: "90",
        payload: text,
        body: JSON.stringify(text),
        read_at: "2026-12-09T12:00:00Z",
      })),
    )
    .throwOnError();
  await page.goto("/clients");
  await signIn(page, user);
  const add = page.getByRole("button", { name: "Add client" });
  await expect(add).toBeEnabled();
  let reads = 0;
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "GET") reads++;
    await route.continue();
  });
  await add.click();
  await expect(page.getByRole("checkbox", { name: /BigSky Solar/ })).toHaveCount(2);
  expect(reads).toBe(1);
  const name = page.getByLabel("Business name");
  const save = page.getByRole("button", { name: "Create and open workspace" });
  await name.fill("   ");
  await expect(save).toBeDisabled();
  await name.fill("Cancelled");
  await page.getByRole("button", { name: "Cancel" }).click();
  await add.click();
  await expect(name).toHaveValue("");
  await expect(page.getByRole("checkbox", { name: /BigSky Solar/ })).toHaveCount(2);
  expect(reads).toBe(2);
  await page.unroute("**/_serverFn/**");
  await name.fill("blueBONNET HVAC");
  await save.click();
  await expect(page.getByText(/already exists/)).toBeVisible();
  await name.fill("  Harbor Lane  ");
  await save.click();
  await expect(page.getByText("No companies linked.")).toBeVisible();
  await shot("empty");
  await page.getByRole("link", { name: "Agency", exact: true }).click();
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(page.getByRole("link", { name: /Harbor Lane.*No linked/ })).toBeVisible();
  await add.click();
  await name.fill("Harbor Solar");
  await expect(
    page.getByRole("checkbox", { name: /Bluebonnet HVAC.*Unlink there first/ }),
  ).toBeDisabled();
  const search = page.getByRole("dialog").getByRole("searchbox");
  await page.getByRole("checkbox", { name: /Test company/ }).check();
  await db
    .from("callsling_companies")
    .update({ client_id: id })
    .eq("company_id", "3")
    .throwOnError();
  await save.click();
  await expect(page.getByRole("checkbox", { name: /Test company.*Bluebonnet/ })).toBeDisabled();
  await expect(name).toHaveValue("Harbor Solar");
  await expect(page.getByRole("alert")).toContainText("Company links changed");
  await shot("stale");
  const installs = page.getByRole("checkbox", { name: /BigSky Solar Installs/ });
  const service = page.getByRole("checkbox", { name: /BigSky Solar Service/ });
  await search.fill("555-0103");
  await expect(installs).toBeVisible();
  await expect(service).toHaveCount(0);
  await expect(installs).toHaveAccessibleName(/0100.*0103.*1 call · 0 texts/);
  await installs.check();
  await shot("search-by-number");
  await search.fill("service");
  await expect(service).toBeVisible();
  await expect(installs).toHaveCount(0);
  await expect(service).toHaveAccessibleName(/1 call · 1 text/);
  await service.check();
  await shot("search-by-name");
  await search.clear();
  await expect(installs).toBeChecked();
  await expect(service).toBeChecked();
  await expect(page.getByText(/2 selected/)).toBeVisible();
  await shot("add");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "POST") {
      writes++;
      await held;
    }
    await route.continue();
  });
  await save.click();
  await expect(save).toBeDisabled();
  await expect(page.getByText("Creating client…")).toBeVisible();
  await expect(name).toHaveValue("Harbor Solar");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeDisabled();
  release();
  const main = page.getByRole("main");
  await expect(main).toContainText("2 calls including repeats");
  expect(writes).toBe(1);
  await shot("created");
  await page.reload();
  await expect(main).toContainText("2 calls including repeats");
  await page.getByRole("button", { name: /Switch workspace/ }).click();
  await expect(page.getByRole("link", { name: /Harbor Solar/ })).toHaveCount(1);
  await page.getByRole("link", { name: "Agency (all clients)" }).click();
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(main).toContainText("2 linked · BigSky Solar Installs, BigSky Solar Service");
  await shot("links");
});
